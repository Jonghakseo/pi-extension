import type { OpenAISearchContext } from "../openai-search.js";
import type { SearchOptions, SearchResponse } from "../search-types.js";
import type { ProviderSpec } from "./base.js";

export interface SearchCallOptions extends SearchOptions {
	includeContent?: boolean;
}

/** A search provider: its spec plus one call. Failures may be thrown raw; the runner classifies them. */
export interface SearchAdapter {
	readonly spec: ProviderSpec;
	search(query: string, options: SearchCallOptions, ctx?: OpenAISearchContext): Promise<SearchResponse>;
	/** Fingerprint of the credential `search` would send, undefined when it would send none. */
	credential?(ctx?: OpenAISearchContext): Promise<string | undefined>;
}
