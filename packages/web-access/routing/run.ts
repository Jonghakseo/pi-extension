/**
 * Ranked failover: try providers in order, record every attempt, and cool down
 * providers that are rate limited, rejected our credential, or ran out of quota.
 *
 * Rules ported from freescraperapi `engine.py` (`_run`, `_attempt`)
 * (https://github.com/Atipico1/freescraperapi, commit 4012b5a), MIT License,
 * Copyright (c) 2026 Seongil Park. Differences: no planner, ledger, health or cache yet;
 * the caller's abort never falls back; an `auth` failure with no credential sent does not
 * cool the provider down (nothing of ours was rejected); the last provider in a route is
 * called even while cooling down, so a cooldown never fails a request on its own.
 */
import {
	type ErrorKind,
	type ProviderError,
	type ProviderSpec,
	type QuotaReset,
	sentCredentialOf,
	toProviderError,
} from "../providers/base.js";
import { type Cooldown, type CooldownStore, createFileCooldownStore } from "./cooldowns.js";

export type AttemptOutcome = "ok" | "empty" | "skipped" | "aborted" | ErrorKind;

export interface Attempt {
	provider: string;
	outcome: AttemptOutcome;
	ms: number;
	/** The error text, or why the provider was skipped. */
	detail?: string;
}

export interface RouteStep<T> {
	spec: ProviderSpec;
	/** Limit for this attempt; undefined leaves the provider's own default. */
	timeoutMs?: number;
	/** `timeoutMs` is the step limit, cut down to what is left of the deadline. */
	call: (timeoutMs: number | undefined) => Promise<T>;
	/** Fingerprint of the credential the call would use, undefined when it has none. */
	credential?: () => Promise<string | undefined>;
}

export interface RunOptions<T> {
	signal?: AbortSignal;
	/** Total time for the whole route, ms. */
	deadlineMs?: number;
	/** An empty answer moves on to the next provider; the last one is returned if nothing better comes. */
	isEmpty?: (value: T) => boolean;
	/** Receives every attempt as it happens, also when the route throws. */
	attempts?: Attempt[];
	store?: CooldownStore;
}

export interface RouteSuccess<T> {
	value: T;
	spec: ProviderSpec;
	attempts: Attempt[];
}

export type RouteFailure = "stopped" | "all_failed" | "deadline";

/** A provider that failed, or one skipped because it was cooling down, in route order. */
export type RouteProblem = { spec: ProviderSpec; error: ProviderError } | { spec: ProviderSpec; cooldown: Cooldown };

export class RouteError extends Error {
	readonly reason: RouteFailure;
	readonly attempts: Attempt[];
	readonly problems: RouteProblem[];

	constructor(reason: RouteFailure, message: string, attempts: Attempt[], problems: RouteProblem[]) {
		super(message);
		this.name = "RouteError";
		this.reason = reason;
		this.attempts = attempts;
		this.problems = problems;
	}
}

const RATE_LIMIT_DEFAULT_S = 60;
/** Longest a rate limit benches a provider, whatever retry-after says. */
const MAX_RATE_LIMIT_COOLDOWN_MS = 60 * 60 * 1000;
/** Keyless limits are short-lived and unpublished, so a keyless quota error without a reset waits this long. */
const KEYLESS_QUOTA_COOLDOWN_MS = 60 * 60 * 1000;
const AUTH_COOLDOWN_MS = 6 * 60 * 60 * 1000;
const MAX_QUOTA_COOLDOWN_MS = 31 * 24 * 60 * 60 * 1000;
const MIN_TIME_LEFT_MS = 100;
const MAX_DETAIL_CHARS = 300;
const STOP_KINDS: ReadonlySet<ErrorKind> = new Set(["not_found", "invalid"]);

function shortText(text: string, max = MAX_DETAIL_CHARS): string {
	const flat = text.replace(/\s+/g, " ").trim();
	return flat.length > max ? `${flat.slice(0, max)}...` : flat;
}

export function quotaResetAt(reset: QuotaReset, now: number): number {
	if (reset.kind === "after") return now + reset.seconds * 1000;
	const date = new Date(now);
	const nextMonth = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
	return Math.min(nextMonth, now + MAX_QUOTA_COOLDOWN_MS);
}

export function describeCooldown(cooldown: Cooldown): string {
	return `cooling down until ${new Date(cooldown.until).toISOString().replace(/\.\d{3}Z$/, "Z")} (${cooldown.reason})`;
}

/** The cooldown a failure earns, or undefined when the provider stays available. */
function cooldownFor(
	spec: ProviderSpec,
	error: ProviderError,
	credential: string | undefined,
	now: number,
): Cooldown | undefined {
	const detail = shortText(error.message, 200);
	if (error.kind === "rate_limited") {
		return {
			until: now + Math.min((error.retryAfterS ?? RATE_LIMIT_DEFAULT_S) * 1000, MAX_RATE_LIMIT_COOLDOWN_MS),
			kind: error.kind,
			reason: `rate limited: ${detail}`,
		};
	}
	if (error.kind === "auth") {
		// Nothing of ours was rejected when no credential went out (keyless access, no login).
		if (credential === undefined) return undefined;
		return { until: now + AUTH_COOLDOWN_MS, kind: error.kind, reason: `credential rejected: ${detail}`, credential };
	}
	if (error.kind === "quota_exhausted") {
		let until: number;
		if (error.retryAfterS !== undefined) until = now + Math.min(error.retryAfterS * 1000, MAX_QUOTA_COOLDOWN_MS);
		else if (credential === undefined)
			until = Math.min(quotaResetAt(spec.quotaReset, now), now + KEYLESS_QUOTA_COOLDOWN_MS);
		else until = quotaResetAt(spec.quotaReset, now);
		return { until, kind: error.kind, reason: `quota exhausted: ${detail}`, credential: credential ?? null };
	}
	return undefined;
}

async function currentCredential<T>(step: RouteStep<T>): Promise<string | undefined> {
	try {
		return await step.credential?.();
	} catch {
		return undefined;
	}
}

/** A cooldown tied to a credential lapses as soon as a different credential is in use. */
async function activeCooldown<T>(step: RouteStep<T>, store: CooldownStore, now: number): Promise<Cooldown | undefined> {
	let cooldown: Cooldown | undefined;
	try {
		cooldown = store.get(step.spec.id, now);
	} catch {
		return undefined;
	}
	if (!cooldown || cooldown.credential === undefined) return cooldown;
	const credential = (await currentCredential(step)) ?? null;
	return credential === cooldown.credential ? cooldown : undefined;
}

function problemText(problem: RouteProblem): string {
	return "error" in problem
		? `${problem.spec.name}: ${problem.error.message}`
		: `${problem.spec.name} ${describeCooldown(problem.cooldown)}`;
}

/**
 * Run `steps` in order until one answers. Throws the caller's own error when the signal
 * aborts (no fallback), otherwise a RouteError carrying every failure.
 */
export async function runRoute<T>(
	steps: readonly RouteStep<T>[],
	options: RunOptions<T> = {},
): Promise<RouteSuccess<T>> {
	const attempts = options.attempts ?? [];
	const store = options.store ?? createFileCooldownStore();
	const started = performance.now();
	const problems: RouteProblem[] = [];
	let lastEmpty: { value: T; spec: ProviderSpec } | undefined;
	let outOfTime = false;

	for (const [index, step] of steps.entries()) {
		const { spec } = step;
		// The last provider in the route is always called: skipping it would only turn the
		// request into a failure, while the provider may well answer again.
		const isLast = index === steps.length - 1;
		const cooldown = isLast ? undefined : await activeCooldown(step, store, Date.now());
		if (cooldown) {
			problems.push({ spec, cooldown });
			attempts.push({ provider: spec.id, outcome: "skipped", ms: 0, detail: describeCooldown(cooldown) });
			continue;
		}

		let timeoutMs = step.timeoutMs;
		if (options.deadlineMs !== undefined) {
			const left = options.deadlineMs - (performance.now() - started);
			if (left <= MIN_TIME_LEFT_MS) {
				outOfTime = true;
				break;
			}
			timeoutMs = Math.min(timeoutMs ?? Number.POSITIVE_INFINITY, Math.floor(left));
		}

		const t0 = performance.now();
		let value: T;
		try {
			value = await step.call(timeoutMs);
		} catch (err) {
			const ms = Math.round(performance.now() - t0);
			if (options.signal?.aborted) {
				// The user stopped the call: report it as is and try nobody else.
				attempts.push({ provider: spec.id, outcome: "aborted", ms });
				throw err;
			}
			const error = toProviderError(err);
			attempts.push({ provider: spec.id, outcome: error.kind, ms, detail: shortText(error.message) });
			problems.push({ spec, error });
			// A cooldown names the credential the request went out with. Adapters report it; looking
			// it up now is only a fallback, since a key or token may have changed during the call.
			const sent = sentCredentialOf(err);
			const credential = sent !== undefined ? (sent ?? undefined) : await currentCredential(step);
			const next = cooldownFor(spec, error, credential, Date.now());
			if (next) {
				try {
					store.set(spec.id, next);
				} catch {
					// Remembering the cooldown is best effort.
				}
			}
			if (STOP_KINDS.has(error.kind)) {
				// Any provider would give the same answer.
				throw new RouteError("stopped", error.message, attempts, problems);
			}
			continue;
		}

		const ms = Math.round(performance.now() - t0);
		if (options.isEmpty?.(value)) {
			attempts.push({ provider: spec.id, outcome: "empty", ms });
			lastEmpty = { value, spec };
			continue;
		}
		attempts.push({ provider: spec.id, outcome: "ok", ms });
		return { value, spec, attempts };
	}

	if (lastEmpty) return { ...lastEmpty, attempts };
	if (outOfTime) {
		throw new RouteError("deadline", ["Deadline reached", ...problems.map(problemText)].join("\n"), attempts, problems);
	}
	let message = "No provider to try";
	for (const problem of problems) if ("error" in problem) message = problem.error.message;
	throw new RouteError("all_failed", message, attempts, problems);
}
