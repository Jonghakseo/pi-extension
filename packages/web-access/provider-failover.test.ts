import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setConfigPathForTests } from "./config.js";
import { clearResults } from "./storage.js";
import { registerWebSearchTool } from "./web-search-tool.js";

// End to end through the web_search tool: only fetch is fake, the providers, runner and
// cooldown file are the real ones.

const CODEX_URL = "https://chatgpt.com/backend-api/codex/responses";
const EXA_MCP_URL = "https://mcp.exa.ai/mcp";
const TOKEN = "codex-token-1";

type Attempt = { query: string; provider: string; outcome: string; ms: number; detail?: string };
type ToolResult = {
	isError?: boolean;
	content: Array<{ type: string; text?: string }>;
	structuredContent?: { queries: Array<{ provider?: string; error: string | null; attempts?: Attempt[] }> };
	details: { provider?: string | null; attempts?: Attempt[]; attemptSummary?: string | null };
};
type Tool = {
	execute: (
		id: string,
		params: Record<string, unknown>,
		signal?: AbortSignal,
		onUpdate?: unknown,
		ctx?: unknown,
	) => Promise<ToolResult>;
};

function webSearchTool(): Tool {
	let tool: Tool | undefined;
	registerWebSearchTool({
		registerTool: (registered: Tool) => {
			tool = registered;
		},
		appendEntry: () => {},
		sendMessage: () => {},
		on: () => {},
	} as unknown as ExtensionAPI);
	if (!tool) throw new Error("web_search was not registered");
	return tool;
}

function codexCtx(token = TOKEN) {
	return {
		model: { provider: "openai-codex", id: "gpt-5.4" },
		modelRegistry: {
			getAll: () => [{ provider: "openai-codex", id: "gpt-5.4" }],
			getApiKeyAndHeaders: async () => ({ ok: true, apiKey: token, headers: {} }),
		},
	};
}

const otherCtx = { model: { provider: "anthropic", id: "claude" }, modelRegistry: { getAll: () => [] } };

function codexAnswer(): Response {
	const events = [
		{ type: "response.output_item.done", item: { type: "web_search_call", action: { sources: [] } } },
		{
			type: "response.output_item.done",
			item: {
				type: "message",
				content: [
					{
						type: "output_text",
						text: "Answer from Codex",
						annotations: [
							{ type: "url_citation", url: "https://o.example/", title: "O", start_index: 0, end_index: 6 },
						],
					},
				],
			},
		},
		{ type: "response.completed", response: { output: [] } },
	];
	return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(""));
}

function exaAnswer(): Response {
	const text = "Title: From Exa\nURL: https://e.example/page\nText: Exa body text";
	return new Response(`data: ${JSON.stringify({ result: { content: [{ type: "text", text }] } })}\n`);
}

type Handler = (init: RequestInit | undefined) => Response | Promise<Response>;

function stubFetch(handlers: { codex?: Handler; exa?: Handler }) {
	const calls = { codex: 0, exa: 0 };
	const fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => {
		const url = String(input);
		if (url === CODEX_URL && handlers.codex) {
			calls.codex++;
			return handlers.codex(init);
		}
		if (url === EXA_MCP_URL && handlers.exa) {
			calls.exa++;
			return handlers.exa(init);
		}
		throw new Error(`unexpected fetch ${url}`);
	});
	vi.stubGlobal("fetch", fetchMock);
	return calls;
}

let dir: string;
let statePath: string;
const originalKey = process.env.EXA_API_KEY;
const originalHome = process.env.HOME;

function cooldowns(): Record<string, { until: string; kind: string; reason: string; credential?: string | null }> {
	try {
		return JSON.parse(readFileSync(statePath, "utf-8")).cooldowns;
	} catch {
		return {};
	}
}

const text = (result: ToolResult) => result.content.map((part) => part.text ?? "").join("\n");
const outcomes = (result: ToolResult) => result.details.attempts?.map((a) => `${a.provider}:${a.outcome}`);

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "web-access-failover-"));
	setConfigPathForTests(join(dir, "web-search.json"));
	statePath = join(dir, "web-access", "state.json");
	delete process.env.EXA_API_KEY;
	clearResults();
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	setConfigPathForTests(null);
	process.env.HOME = originalHome;
	if (originalKey === undefined) delete process.env.EXA_API_KEY;
	else process.env.EXA_API_KEY = originalKey;
	rmSync(dir, { recursive: true, force: true });
});

describe("web_search failover", () => {
	it("answers from Codex on a Codex model and reports one attempt", async () => {
		const calls = stubFetch({ codex: () => codexAnswer(), exa: () => exaAnswer() });

		const result = await webSearchTool().execute("1", { query: "q" }, undefined, undefined, codexCtx());

		expect(text(result)).toContain("Answer from Codex");
		expect(calls).toEqual({ codex: 1, exa: 0 });
		expect(outcomes(result)).toEqual(["openai:ok"]);
		expect(result.details.provider).toBe("openai");
		expect(result.structuredContent?.queries[0]?.attempts?.[0]).toMatchObject({ provider: "openai", outcome: "ok" });
	});

	it("moves on to Exa after a Codex 429, tells the model why, and cools Codex down for retry-after", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
		const calls = stubFetch({
			codex: () => new Response("slow down", { status: 429, headers: { "retry-after": "120" } }),
			exa: () => exaAnswer(),
		});

		const result = await webSearchTool().execute("1", { query: "q" }, undefined, undefined, codexCtx());

		expect(result.isError).toBeUndefined();
		expect(text(result)).toContain(
			"Note: OpenAI search failed (OpenAI API error 429: slow down); results below come from Exa.",
		);
		expect(outcomes(result)).toEqual(["openai:rate_limited", "exa:ok"]);
		expect(result.details.provider).toBe("exa");
		expect(result.details.attemptSummary).toMatch(/^openai rate_limited \d+ms → exa ok \d+ms$/);
		expect(calls).toEqual({ codex: 1, exa: 1 });
		expect(cooldowns().openai).toMatchObject({ until: "2026-12-10T12:02:00.000Z", kind: "rate_limited" });
	});

	it("skips a cooling provider without calling it, then tries it again once the cooldown ends", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
		const calls = stubFetch({ codex: () => new Response("busy", { status: 429 }), exa: () => exaAnswer() });
		const tool = webSearchTool();
		await tool.execute("1", { query: "q" }, undefined, undefined, codexCtx());

		vi.setSystemTime(new Date("2026-12-10T12:00:30Z"));
		const during = await tool.execute("2", { query: "q" }, undefined, undefined, codexCtx());

		expect(calls).toEqual({ codex: 1, exa: 2 });
		expect(outcomes(during)).toEqual(["openai:skipped", "exa:ok"]);
		expect(text(during)).toContain("Note: OpenAI search skipped (cooling down until 2026-12-10T12:01:00Z");
		expect(text(during)).toContain("results below come from Exa.");

		vi.setSystemTime(new Date("2026-12-10T12:01:01Z"));
		await tool.execute("3", { query: "q" }, undefined, undefined, codexCtx());
		expect(calls.codex).toBe(2);
	});

	it("still calls an explicitly chosen provider while it is cooling down", async () => {
		const calls = stubFetch({ codex: () => new Response("busy", { status: 429 }) });
		const tool = webSearchTool();
		await tool.execute("1", { query: "q", provider: "openai" }, undefined, undefined, codexCtx());

		const result = await tool.execute("2", { query: "q", provider: "openai" }, undefined, undefined, codexCtx());

		expect(calls.codex).toBe(2);
		expect(result.isError).toBe(true);
		expect(text(result)).toContain("OpenAI API error 429: busy");
		expect(outcomes(result)).toEqual(["openai:rate_limited"]);
	});

	it("still calls Exa, the only provider off Codex, while it is cooling down", async () => {
		let status = 429;
		const calls = stubFetch({
			exa: () => (status === 429 ? new Response("busy", { status: 429 }) : exaAnswer()),
		});
		const tool = webSearchTool();
		await tool.execute("1", { query: "q" }, undefined, undefined, otherCtx);
		expect(cooldowns().exa?.kind).toBe("rate_limited");
		status = 200;

		const result = await tool.execute("2", { query: "q" }, undefined, undefined, otherCtx);

		expect(calls.exa).toBe(2);
		expect(result.isError).toBeUndefined();
		expect(outcomes(result)).toEqual(["exa:ok"]);
	});

	it("keeps the old combined error when both providers fail", async () => {
		stubFetch({
			codex: () => new Response("upstream", { status: 503 }),
			exa: () => new Response("down", { status: 500 }),
		});

		const result = await webSearchTool().execute("1", { query: "q" }, undefined, undefined, codexCtx());

		expect(result.isError).toBe(true);
		expect(text(result)).toContain(
			"Error: Exa MCP error 500: down\nOpenAI search also failed: OpenAI API error 503: upstream",
		);
		expect(outcomes(result)).toEqual(["openai:transient", "exa:transient"]);
		expect(cooldowns()).toEqual({});
	});

	it("still falls back when the Codex endpoint rejects the request itself (4xx is about the account, not the query)", async () => {
		const calls = stubFetch({
			codex: () => new Response('{"detail":"model not supported"}', { status: 400 }),
			exa: () => exaAnswer(),
		});

		const result = await webSearchTool().execute("1", { query: "q" }, undefined, undefined, codexCtx());

		expect(calls).toEqual({ codex: 1, exa: 1 });
		expect(outcomes(result)).toEqual(["openai:transient", "exa:ok"]);
	});

	it("does not fall back or cool down when the user aborts", async () => {
		const controller = new AbortController();
		const calls = stubFetch({
			codex: (init) =>
				new Promise<Response>((_resolve, reject) => {
					init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
					controller.abort();
				}),
			exa: () => exaAnswer(),
		});

		await webSearchTool().execute("1", { query: "q" }, controller.signal, undefined, codexCtx());

		expect(calls).toEqual({ codex: 1, exa: 0 });
		expect(cooldowns()).toEqual({});
	});

	it("tells a refused connection (not sent) from a timeout after sending", async () => {
		const refused = Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } });
		stubFetch({ codex: () => Promise.reject(refused), exa: () => exaAnswer() });
		const connect = await webSearchTool().execute("1", { query: "q" }, undefined, undefined, codexCtx());

		stubFetch({
			codex: () => Promise.reject(new DOMException("The operation was aborted due to timeout", "TimeoutError")),
			exa: () => exaAnswer(),
		});
		const timeout = await webSearchTool().execute("2", { query: "q" }, undefined, undefined, codexCtx());

		expect(outcomes(connect)).toEqual(["openai:transient", "exa:ok"]);
		expect(outcomes(timeout)).toEqual(["openai:uncertain", "exa:ok"]);
		expect(cooldowns()).toEqual({});
	});

	it("cools a rejected login down for 6 hours, but tries again with a new token", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
		const calls = stubFetch({ codex: () => new Response("bad token", { status: 401 }), exa: () => exaAnswer() });
		const tool = webSearchTool();

		await tool.execute("1", { query: "q" }, undefined, undefined, codexCtx("old"));
		expect(cooldowns().openai).toMatchObject({ until: "2026-12-10T18:00:00.000Z", kind: "auth" });
		expect(JSON.stringify(cooldowns())).not.toContain("old");

		const sameToken = await tool.execute("2", { query: "q" }, undefined, undefined, codexCtx("old"));
		expect(outcomes(sameToken)).toEqual(["openai:skipped", "exa:ok"]);
		expect(calls.codex).toBe(1);

		await tool.execute("3", { query: "q" }, undefined, undefined, codexCtx("new"));
		expect(calls.codex).toBe(2);
	});

	it("ties a rejected login to the token the request used, not one set up while it ran", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
		const sentTokens: string[] = [];
		let rotated = false;
		const calls = stubFetch({
			codex: (init) => {
				sentTokens.push(new Headers(init?.headers).get("authorization") ?? "");
				// The login is renewed while the request is in flight.
				rotated = true;
				return new Response("bad token", { status: 401 });
			},
			exa: () => exaAnswer(),
		});
		const ctx = codexCtx();
		ctx.modelRegistry.getApiKeyAndHeaders = async () => ({
			ok: true,
			apiKey: rotated ? "new" : "old",
			headers: {},
		});
		const tool = webSearchTool();

		await tool.execute("1", { query: "q" }, undefined, undefined, ctx);
		expect(sentTokens).toEqual(["Bearer old"]);
		expect(cooldowns().openai?.kind).toBe("auth");

		const second = await tool.execute("2", { query: "q" }, undefined, undefined, ctx);
		expect(calls.codex).toBe(2);
		expect(sentTokens[1]).toBe("Bearer new");
		expect(outcomes(second)).toEqual(["openai:auth", "exa:ok"]);
	});

	it("does not cool down a login that came back after a request sent without one", async () => {
		// The TLA+ counterexample (tla/README.md): nothing was sent, then the same login returns.
		let loggedIn = false;
		const calls = stubFetch({ codex: () => codexAnswer(), exa: () => exaAnswer() });
		const ctx = codexCtx();
		ctx.modelRegistry.getApiKeyAndHeaders = async () => {
			const answer = loggedIn ? { ok: true, apiKey: TOKEN, headers: {} } : { ok: false, apiKey: "", headers: {} };
			loggedIn = true;
			return answer;
		};
		const tool = webSearchTool();

		const first = await tool.execute("1", { query: "q" }, undefined, undefined, ctx);
		const second = await tool.execute("2", { query: "q" }, undefined, undefined, ctx);

		expect(outcomes(first)).toEqual(["openai:auth", "exa:ok"]);
		expect(cooldowns()).toEqual({});
		expect(outcomes(second)).toEqual(["openai:ok"]);
		expect(calls.codex).toBe(1);
	});

	it("does not take a Codex 403 challenge page for a rejected login", async () => {
		const calls = stubFetch({
			codex: () => new Response("<html><body>Just a moment...</body></html>", { status: 403 }),
			exa: () => exaAnswer(),
		});
		const tool = webSearchTool();

		const result = await tool.execute("1", { query: "q" }, undefined, undefined, codexCtx());
		await tool.execute("2", { query: "q" }, undefined, undefined, codexCtx());

		expect(outcomes(result)).toEqual(["openai:transient", "exa:ok"]);
		expect(calls.codex).toBe(2);
		expect(cooldowns()).toEqual({});
	});

	it("does not take a 403 challenge page in front of keyed Exa for a rejected key", async () => {
		// Fresh modules under a temp HOME, so the Exa usage counter is not the real ~/.pi one.
		process.env.HOME = dir;
		process.env.EXA_API_KEY = "exa-key";
		vi.resetModules();
		const config = await import("./config.js");
		config.setConfigPathForTests(join(dir, "web-search.json"));
		const { registerWebSearchTool: register } = await import("./web-search-tool.js");
		let tool: Tool | undefined;
		register({
			registerTool: (registered: Tool) => {
				tool = registered;
			},
			appendEntry: () => {},
			sendMessage: () => {},
			on: () => {},
		} as unknown as ExtensionAPI);
		const urls: string[] = [];
		vi.stubGlobal(
			"fetch",
			vi.fn(async (input: unknown) => {
				urls.push(String(input));
				return new Response("<html><body>Just a moment...</body></html>", { status: 403 });
			}),
		);

		try {
			const first = await tool?.execute("1", { query: "q" }, undefined, undefined, otherCtx);
			await tool?.execute("2", { query: "q" }, undefined, undefined, otherCtx);

			expect(first && outcomes(first)).toEqual(["exa:transient"]);
			expect(urls).toHaveLength(2);
			expect(urls.every((url) => url.startsWith("https://api.exa.ai/"))).toBe(true);
			expect(cooldowns()).toEqual({});
		} finally {
			config.setConfigPathForTests(null);
		}
	});

	it("waits out a Codex usage limit until the reset it reports", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
		const body = JSON.stringify({ error: { type: "usage_limit_reached", resets_in_seconds: 3600 * 3 } });
		stubFetch({ codex: () => new Response(body, { status: 429 }), exa: () => exaAnswer() });

		const result = await webSearchTool().execute("1", { query: "q" }, undefined, undefined, codexCtx());

		expect(outcomes(result)).toEqual(["openai:quota_exhausted", "exa:ok"]);
		expect(cooldowns().openai).toMatchObject({ until: "2026-12-10T15:00:00.000Z", kind: "quota_exhausted" });
	});

	it("does not cool keyless Exa down when it refuses a request sent without a key", async () => {
		const calls = stubFetch({ exa: () => new Response("unauthorized", { status: 401 }) });
		const tool = webSearchTool();

		const first = await tool.execute("1", { query: "q" }, undefined, undefined, otherCtx);
		await tool.execute("2", { query: "q" }, undefined, undefined, otherCtx);

		expect(first.isError).toBe(true);
		expect(text(first)).toContain("Exa MCP error 401: unauthorized");
		expect(outcomes(first)).toEqual(["exa:auth"]);
		expect(calls.exa).toBe(2);
		expect(cooldowns()).toEqual({});
	});

	it("waits at most an hour when keyless Exa says its quota is gone", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
		stubFetch({ exa: () => new Response("free quota exceeded", { status: 429 }) });

		const result = await webSearchTool().execute("1", { query: "q" }, undefined, undefined, otherCtx);

		expect(outcomes(result)).toEqual(["exa:quota_exhausted"]);
		expect(cooldowns().exa?.kind).toBe("quota_exhausted");
		expect(Date.parse(cooldowns().exa?.until ?? "")).toBeLessThanOrEqual(Date.parse("2026-12-10T13:00:00Z"));
	});

	it("survives a damaged state file", async () => {
		mkdirSync(join(dir, "web-access"), { recursive: true });
		writeFileSync(statePath, "{not json");
		stubFetch({ codex: () => new Response("busy", { status: 429 }), exa: () => exaAnswer() });

		const result = await webSearchTool().execute("1", { query: "q" }, undefined, undefined, codexCtx());

		expect(outcomes(result)).toEqual(["openai:rate_limited", "exa:ok"]);
		expect(cooldowns().openai?.kind).toBe("rate_limited");
	});
});
