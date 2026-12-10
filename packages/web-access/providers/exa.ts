import { getExaApiKey, hasExaApiKey, searchWithExa } from "../exa.js";
import { credentialFingerprint, inheritSentCredential, ProviderError, type ProviderSpec } from "./base.js";
import type { SearchAdapter } from "./search-adapter.js";

export const exaSpec: ProviderSpec = {
	id: "exa",
	name: "Exa",
	tasks: ["search"],
	// Without a key the request goes to Exa's keyless MCP endpoint.
	needsKey: false,
	keyEnv: ["EXA_API_KEY"],
	quality: { search: 0.8 },
	cacheable: true,
	// The free tier counts requests per calendar month.
	quotaReset: { kind: "month" },
	docsUrl: "https://exa.ai/pricing",
};

export const exaSearchAdapter: SearchAdapter = {
	spec: exaSpec,
	async search(query, options) {
		const result = await searchWithExa(query, options);
		if (result && "exhausted" in result) {
			throw inheritSentCredential(
				result,
				new ProviderError(
					"quota_exhausted",
					"Exa monthly free tier exhausted (1,000 requests). Resets next month.\n" +
						"  Upgrade at exa.ai/pricing or use Exa MCP without an API key.",
					{ charged: false },
				),
			);
		}
		if (result) return result;
		throw new ProviderError(
			"transient",
			hasExaApiKey()
				? "Exa search returned no results."
				: "Exa search unavailable. Set EXA_API_KEY (or exaApiKey) in ~/.pi/web-search.json or check Exa MCP access.",
		);
	},
	async credential() {
		return credentialFingerprint(getExaApiKey());
	},
};
