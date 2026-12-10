/**
 * Provider contract: what a search/extract provider declares about itself and how its
 * failures are classified.
 *
 * Ported from freescraperapi `src/freescraperapi/providers/base.py`
 * (https://github.com/Atipico1/freescraperapi, commit 4012b5a), MIT License,
 * Copyright (c) 2026 Seongil Park. Only the parts the failover runner needs are here;
 * quota limits (`Limit`, `estimate`, `settle`) come with the quota ledger.
 */
import { createHash } from "node:crypto";

export type Task = "search" | "extract";

/**
 * Why a provider call failed. `not_found` and `invalid` would be the same answer from any
 * provider, so the runner stops on them; every other kind moves on to the next provider.
 */
export type ErrorKind =
	| "quota_exhausted"
	| "rate_limited"
	| "transient"
	| "not_found"
	| "invalid"
	| "auth"
	| "uncertain";

/** When an exhausted provider is worth trying again. */
export type QuotaReset =
	/** The 1st of the next month, UTC (capped at 31 days). */
	| { kind: "month" }
	/** A fixed wait, for providers whose windows are short or not published. */
	| { kind: "after"; seconds: number };

export interface ProviderSpec {
	/** Stable id: the `provider` value tools report and the cooldown key. */
	readonly id: string;
	/** Name shown to the model, e.g. in the fallback note. */
	readonly name: string;
	readonly tasks: readonly Task[];
	/** False when the provider also works without a credential (Exa's keyless MCP). */
	readonly needsKey: boolean;
	/** Environment variables a key is read from, for docs and future routing. */
	readonly keyEnv?: readonly string[];
	/** Relative answer quality per task, 0..1. Not used for routing yet. */
	readonly quality: Partial<Record<Task, number>>;
	/** Whether responses may be cached. Not used yet (no search cache). */
	readonly cacheable: boolean;
	/** Used when the provider says its quota is gone without saying when it comes back. */
	readonly quotaReset: QuotaReset;
	readonly docsUrl?: string;
}

export interface ProviderErrorOptions {
	/** Seconds the provider asked us to wait (retry-after, reset hints). */
	retryAfterS?: number;
	/** Whether the provider billed the call: false = surely not, undefined = unknown. */
	charged?: boolean;
	cause?: unknown;
}

/**
 * A classified provider failure. `message` keeps the provider's own error text so the
 * errors users and the model already see do not change.
 */
export class ProviderError extends Error {
	readonly kind: ErrorKind;
	readonly retryAfterS: number | undefined;
	readonly charged: boolean | undefined;

	constructor(kind: ErrorKind, message: string, options: ProviderErrorOptions = {}) {
		super(message || kind, options.cause === undefined ? undefined : { cause: options.cause });
		this.name = "ProviderError";
		this.kind = kind;
		this.retryAfterS = options.retryAfterS;
		this.charged = options.charged;
	}
}

/** A non-2xx response, thrown where the body has already been read. */
export class HttpStatusError extends Error {
	readonly status: number;
	readonly body: string;
	readonly retryAfter: string | null;

	constructor(message: string, status: number, body: string, retryAfter: string | null = null) {
		super(message);
		this.name = "HttpStatusError";
		this.status = status;
		this.body = body;
		this.retryAfter = retryAfter;
	}
}

// Narrower than freescraperapi's list on purpose: a wrong quota guess here costs a cooldown
// until the month's reset, so only words that cannot mean a rate limit or a permission count.
const QUOTA_WORDS = ["quota", "credit", "plan limit"];
// Rejected keys that some providers report as 400/422 (Brave, YouTube, Scrapingdog).
const BAD_KEY_PHRASES = [
	"subscription_token_invalid",
	"api key not valid",
	"api_key is not valid",
	"your api key is valid",
];

function isJson(body: string): boolean {
	try {
		JSON.parse(body);
		return true;
	} catch {
		return false;
	}
}

/** Seconds from a `retry-after` header: delta seconds or an HTTP date. */
export function parseRetryAfter(value: string | null | undefined, now: number = Date.now()): number | undefined {
	if (value == null) return undefined;
	const trimmed = value.trim();
	if (!trimmed) return undefined;
	const seconds = Number(trimmed);
	if (Number.isFinite(seconds)) return seconds >= 0 ? seconds : undefined;
	const at = Date.parse(trimmed);
	if (Number.isNaN(at)) return undefined;
	return Math.max(0, (at - now) / 1000);
}

/**
 * Map a non-2xx provider response to a ProviderError. `message` replaces the default
 * `HTTP <status>` text, so callers can keep the error they used to throw.
 */
export function classifyHttp(
	status: number,
	body: string,
	retryAfter?: string | null,
	message?: string,
): ProviderError {
	const text = body.slice(0, 800).toLowerCase();
	const retryAfterS = parseRetryAfter(retryAfter);
	const has = (words: readonly string[]) => words.some((word) => text.includes(word));
	const msg = (fallback: string) => message ?? fallback;
	if ((status === 401 || status === 403) && has(QUOTA_WORDS)) {
		return new ProviderError("quota_exhausted", msg(`HTTP ${status}`), { charged: false });
	}
	if (status === 403 && !isJson(body)) {
		// Not in freescraperapi: an API refuses a key in JSON, so a non-JSON 403 (empty, or an
		// HTML page such as a Cloudflare challenge) comes from a proxy or bot check in between.
		return new ProviderError("transient", msg("HTTP 403"), { retryAfterS });
	}
	if (status === 401 || status === 403 || ((status === 400 || status === 422) && has(BAD_KEY_PHRASES))) {
		return new ProviderError("auth", msg(`HTTP ${status}`), { charged: false });
	}
	if (status === 402) return new ProviderError("quota_exhausted", msg("HTTP 402"), { charged: false });
	if (status === 429 && has(QUOTA_WORDS)) {
		// Some quotas are per minute; a retry-after beats waiting for the month's reset.
		return new ProviderError("quota_exhausted", msg("HTTP 429"), { retryAfterS, charged: false });
	}
	if (status === 429) return new ProviderError("rate_limited", msg("HTTP 429"), { retryAfterS, charged: false });
	if (status === 404 || status === 410) return new ProviderError("not_found", msg(`HTTP ${status}`));
	if (status === 400 || status === 422) {
		return new ProviderError("invalid", msg(`HTTP ${status}: ${body.slice(0, 200)}`), { charged: false });
	}
	return new ProviderError("transient", msg(`HTTP ${status}`), { retryAfterS });
}

// Failures before the request reached the provider: never charged.
const CONNECT_CODES = new Set([
	"ECONNREFUSED",
	"ENOTFOUND",
	"EAI_AGAIN",
	"EHOSTUNREACH",
	"ENETUNREACH",
	"UND_ERR_CONNECT_TIMEOUT",
]);
// The request went out and the answer did not come back in time: maybe charged.
const RESPONSE_TIMEOUT_CODES = new Set(["UND_ERR_HEADERS_TIMEOUT", "UND_ERR_BODY_TIMEOUT"]);

function errorCode(err: unknown): string | undefined {
	for (let current = err, depth = 0; current && typeof current === "object" && depth < 4; depth++) {
		const code = (current as { code?: unknown }).code;
		if (typeof code === "string") return code;
		current = (current as { cause?: unknown }).cause;
	}
	return undefined;
}

/**
 * Classify anything an adapter threw. A connection that never opened is `transient` and
 * not charged; a timeout after the request was sent is `uncertain` (maybe charged); an
 * HTTP status goes through `classifyHttp`; anything else is `transient` with unknown charge.
 */
export function toProviderError(err: unknown): ProviderError {
	if (err instanceof ProviderError) return err;
	if (err instanceof HttpStatusError) {
		const classified = classifyHttp(err.status, err.body, err.retryAfter, err.message);
		return new ProviderError(classified.kind, err.message, {
			retryAfterS: classified.retryAfterS,
			charged: classified.charged,
			cause: err,
		});
	}
	const message = err instanceof Error ? err.message : String(err);
	const code = errorCode(err);
	if (code && CONNECT_CODES.has(code)) return new ProviderError("transient", message, { charged: false, cause: err });
	if ((err instanceof Error && err.name === "TimeoutError") || (code && RESPONSE_TIMEOUT_CODES.has(code))) {
		return new ProviderError("uncertain", message, { cause: err });
	}
	return new ProviderError("transient", message, { cause: err });
}

/** Short, one-way id of a credential, so a cooldown can tell keys apart without storing them. */
export function credentialFingerprint(secret: string | null | undefined): string | undefined {
	if (!secret) return undefined;
	return createHash("sha256").update(secret).digest("hex").slice(0, 16);
}

// The credential a request actually went out with, keyed by the error (or result) it produced.
// Looking it up again after the fact can see a key or token that changed in between.
const sentCredentials = new WeakMap<object, string | null>();

/** Remember which credential (by fingerprint; null for none) produced `target`. Returns `target`. */
export function markSentCredential<T>(target: T, secret: string | null | undefined): T {
	if (target && typeof target === "object") sentCredentials.set(target, credentialFingerprint(secret) ?? null);
	return target;
}

/** Carry the sent credential from one object (a result, the original error) to another. */
export function inheritSentCredential<T>(from: unknown, to: T): T {
	const sent = sentCredentialOf(from);
	if (sent !== undefined && to && typeof to === "object") sentCredentials.set(to, sent);
	return to;
}

/**
 * Fingerprint of the credential that `err` (or an error in its `cause` chain) was sent with:
 * null when it went out without one, undefined when the adapter did not say.
 */
export function sentCredentialOf(err: unknown): string | null | undefined {
	for (let current = err, depth = 0; current && typeof current === "object" && depth < 5; depth++) {
		if (sentCredentials.has(current)) return sentCredentials.get(current);
		current = (current as { cause?: unknown }).cause;
	}
	return undefined;
}
