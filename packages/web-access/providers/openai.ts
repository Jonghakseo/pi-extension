import { OPENAI_LOGIN_REQUIRED_MESSAGE, resolveOpenAIAuth, searchWithOpenAI } from "../openai-search.js";
import {
	classifyHttp,
	credentialFingerprint,
	HttpStatusError,
	ProviderError,
	type ProviderSpec,
	toProviderError,
} from "./base.js";
import type { SearchAdapter } from "./search-adapter.js";

export const openaiSpec: ProviderSpec = {
	id: "openai",
	name: "OpenAI",
	tasks: ["search"],
	// Needs the Codex (ChatGPT subscription) login from Pi's /login.
	needsKey: true,
	quality: { search: 0.9 },
	cacheable: true,
	// Codex usage limits reset on rolling windows (hours to a week) and the error usually
	// says when; without that, look again in an hour rather than at the month's end.
	quotaReset: { kind: "after", seconds: 60 * 60 },
	docsUrl: "https://chatgpt.com/codex",
};

const QUOTA_ERROR_TYPES = new Set(["usage_limit_reached", "insufficient_quota"]);

function codexErrorBody(body: string): Record<string, unknown> | undefined {
	try {
		const parsed = JSON.parse(body) as { error?: unknown; detail?: unknown };
		const error = parsed?.error ?? parsed?.detail;
		return error && typeof error === "object" ? (error as Record<string, unknown>) : undefined;
	} catch {
		return undefined;
	}
}

function isJson(body: string): boolean {
	try {
		JSON.parse(body);
		return true;
	} catch {
		return false;
	}
}

/** Seconds until a Codex usage limit resets, from `resets_in_seconds` or `resets_at` (epoch seconds). */
function resetSeconds(error: Record<string, unknown>, now: number): number | undefined {
	if (typeof error.resets_in_seconds === "number" && error.resets_in_seconds >= 0) return error.resets_in_seconds;
	if (typeof error.resets_at === "number") return Math.max(0, error.resets_at - now / 1000);
	return undefined;
}

export function classifyOpenAIError(err: unknown, now: number = Date.now()): ProviderError {
	if (err instanceof Error && err.message === OPENAI_LOGIN_REQUIRED_MESSAGE) {
		// No request was sent; the runner does not cool a provider down for a missing login.
		return new ProviderError("auth", err.message, { charged: false, cause: err });
	}
	if (!(err instanceof HttpStatusError)) return toProviderError(err);
	const codexError = codexErrorBody(err.body);
	const type =
		typeof codexError?.type === "string"
			? codexError.type
			: typeof codexError?.code === "string"
				? codexError.code
				: "";
	if (codexError && QUOTA_ERROR_TYPES.has(type)) {
		return new ProviderError("quota_exhausted", err.message, {
			retryAfterS: resetSeconds(codexError, now),
			charged: false,
			cause: err,
		});
	}
	const classified = classifyHttp(err.status, err.body, err.retryAfter, err.message);
	if (err.status === 403 && !isJson(err.body)) {
		// A non-JSON 403 is a proxy or bot challenge page (e.g. Cloudflare), not Codex refusing the login.
		return new ProviderError("transient", err.message, { retryAfterS: classified.retryAfterS, cause: err });
	}
	// A 4xx from the Codex endpoint is about this account, model or endpoint, not the query,
	// so another provider can still answer it: keep falling back as before.
	const kind = classified.kind === "not_found" || classified.kind === "invalid" ? "transient" : classified.kind;
	return new ProviderError(kind, err.message, {
		retryAfterS: classified.retryAfterS,
		charged: classified.charged,
		cause: err,
	});
}

export const openaiSearchAdapter: SearchAdapter = {
	spec: openaiSpec,
	async search(query, options, ctx) {
		try {
			return await searchWithOpenAI(query, options, ctx);
		} catch (err) {
			if (options.signal?.aborted) throw err;
			throw classifyOpenAIError(err);
		}
	},
	async credential(ctx) {
		return credentialFingerprint((await resolveOpenAIAuth(ctx))?.apiKey);
	},
};
