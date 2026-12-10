/**
 * Every provider the package knows, listed by hand: Pi loads the package's .ts files
 * without a bundler, so there is no directory scan or dynamic import.
 */
import { exaSearchAdapter } from "./exa.js";
import { openaiSearchAdapter } from "./openai.js";
import type { SearchAdapter } from "./search-adapter.js";

export const SEARCH_ADAPTERS: readonly SearchAdapter[] = [exaSearchAdapter, openaiSearchAdapter];

const byId = new Map<string, SearchAdapter>();
for (const adapter of SEARCH_ADAPTERS) {
	if (byId.has(adapter.spec.id)) throw new Error(`Duplicate web-access provider id: ${adapter.spec.id}`);
	byId.set(adapter.spec.id, adapter);
}

export function getSearchAdapter(id: string): SearchAdapter {
	const adapter = byId.get(id);
	if (!adapter) throw new Error(`Unknown web-access provider: ${id}`);
	return adapter;
}
