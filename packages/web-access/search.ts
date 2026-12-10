import { isOpenAISubscriptionModelSelected, type OpenAISearchContext } from "./openai-search.js";
import type { ProviderSpec } from "./providers/base.js";
import { getSearchAdapter } from "./providers/registry.js";
import type { SearchCallOptions } from "./providers/search-adapter.js";
import {
	type Attempt,
	describeCooldown,
	RouteError,
	type RouteProblem,
	type RouteStep,
	runRoute,
} from "./routing/run.js";
import type { SearchResponse } from "./search-types.js";

/** `auto` only spends this long on OpenAI before falling back to Exa; an explicit `openai` keeps the 60s default. */
const AUTO_OPENAI_TIMEOUT_MS = 20_000;
const MAX_FALLBACK_REASON_CHARS = 200;

export type SearchProvider = "auto" | "exa" | "openai";

export interface AttributedSearchResponse extends SearchResponse {
	provider: "exa" | "openai";
}

export interface FullSearchOptions extends SearchCallOptions {
	/** `auto` (default) tries OpenAI first on a Codex subscription model, then Exa. */
	provider?: SearchProvider;
	/** Called once with every provider attempt, whether the search succeeds or throws. */
	onAttempts?: (attempts: Attempt[]) => void;
}

export function isSearchProvider(value: unknown): value is SearchProvider {
	return value === "auto" || value === "exa" || value === "openai";
}

interface RouteEntry {
	id: "exa" | "openai";
	timeoutMs?: number;
}

/** The ranked provider list for a request. Explicit providers get no fallback. */
export function searchRoute(provider: SearchProvider, ctx?: OpenAISearchContext): RouteEntry[] {
	if (provider === "exa") return [{ id: "exa" }];
	if (provider === "openai") return [{ id: "openai" }];
	if (isOpenAISubscriptionModelSelected(ctx)) {
		return [{ id: "openai", timeoutMs: AUTO_OPENAI_TIMEOUT_MS }, { id: "exa" }];
	}
	return [{ id: "exa" }];
}

function shortReason(text: string): string {
	const reason = text.replace(/\s+/g, " ");
	return reason.length > MAX_FALLBACK_REASON_CHARS ? `${reason.slice(0, MAX_FALLBACK_REASON_CHARS)}...` : reason;
}

function isEmptyResponse(response: SearchResponse): boolean {
	return !response.answer.trim() && response.results.length === 0 && !response.inlineContent?.length;
}

/** Tell the model why the answer is not from the provider it would expect, from the attempts before the winner. */
function fallbackNote(attempts: Attempt[], winner: ProviderSpec, names: Map<string, string>): string | undefined {
	const parts: string[] = [];
	for (const attempt of attempts) {
		if (attempt.provider === winner.id) break;
		const name = names.get(attempt.provider) ?? attempt.provider;
		if (attempt.outcome === "skipped") parts.push(`${name} search skipped (${shortReason(attempt.detail ?? "")})`);
		else if (attempt.outcome === "empty") parts.push(`${name} search returned no results`);
		else parts.push(`${name} search failed (${shortReason(attempt.detail ?? attempt.outcome)})`);
	}
	return parts.length > 0 ? `Note: ${parts.join("; ")}; results below come from ${winner.name}.` : undefined;
}

/** Keep the old error text: the last problem first, then what happened to the providers before it. */
function routeErrorMessage(err: RouteError): string {
	if (err.reason === "deadline" || err.problems.length === 0) return err.message;
	const describe = (problem: RouteProblem, earlier: boolean) => {
		if ("cooldown" in problem) return `${problem.spec.name} search skipped: ${describeCooldown(problem.cooldown)}`;
		return earlier ? `${problem.spec.name} search also failed: ${problem.error.message}` : problem.error.message;
	};
	const last = err.problems.at(-1) as RouteProblem;
	return [describe(last, false), ...err.problems.slice(0, -1).map((problem) => describe(problem, true))].join("\n");
}

export async function search(
	query: string,
	options: FullSearchOptions = {},
	ctx?: OpenAISearchContext,
): Promise<AttributedSearchResponse> {
	const { provider = "auto", onAttempts, ...callOptions } = options;
	const route = searchRoute(provider, ctx);
	const names = new Map(route.map(({ id }) => [id, getSearchAdapter(id).spec.name]));
	const steps: RouteStep<SearchResponse>[] = route.map(({ id, timeoutMs }) => {
		const adapter = getSearchAdapter(id);
		return {
			spec: adapter.spec,
			timeoutMs,
			call: (limit) =>
				adapter.search(query, limit === undefined ? callOptions : { ...callOptions, timeoutMs: limit }, ctx),
			credential: async () => adapter.credential?.(ctx),
		};
	});

	const attempts: Attempt[] = [];
	try {
		const { value, spec } = await runRoute(steps, { signal: options.signal, isEmpty: isEmptyResponse, attempts });
		const note = fallbackNote(attempts, spec, names);
		const answer = note ? (value.answer ? `${note}\n\n${value.answer}` : note) : value.answer;
		return { ...value, answer, provider: spec.id as AttributedSearchResponse["provider"] };
	} catch (err) {
		if (!(err instanceof RouteError)) throw err;
		// A lone failure keeps its own error object and text.
		const only = err.problems.length === 1 ? err.problems[0] : undefined;
		if (only && "error" in only) throw only.error;
		throw new Error(routeErrorMessage(err));
	} finally {
		onAttempts?.(attempts);
	}
}
