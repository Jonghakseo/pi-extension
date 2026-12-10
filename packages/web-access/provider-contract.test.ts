import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	classifyHttp,
	HttpStatusError,
	type ProviderSpec,
	parseRetryAfter,
	toProviderError,
} from "./providers/base.js";
import { createFileCooldownStore } from "./routing/cooldowns.js";
import { RouteError, type RouteStep, runRoute } from "./routing/run.js";

describe("classifyHttp", () => {
	it.each([
		[401, "Invalid API key", "auth"],
		[403, '{"error":"forbidden"}', "auth"],
		[403, "<html><body>Just a moment...</body></html>", "transient"],
		[403, "", "transient"],
		[403, "You have run out of credits", "quota_exhausted"],
		[400, '{"error":"API key not valid. Please pass a valid API key."}', "auth"],
		[402, "Payment required", "quota_exhausted"],
		[429, "Too many requests", "rate_limited"],
		[429, "You exceeded your current quota", "quota_exhausted"],
		[429, "You have exceeded your rate limit", "rate_limited"],
		[403, '{"message":"insufficient permissions"}', "auth"],
		[404, "Not found", "not_found"],
		[410, "Gone", "not_found"],
		[400, "query must not be empty", "invalid"],
		[422, "unknown field", "invalid"],
		[500, "Internal error", "transient"],
		[503, "Service unavailable", "transient"],
	])("HTTP %i %j is %s", (status, body, kind) => {
		expect(classifyHttp(status, body).kind).toBe(kind);
	});

	it("says a rejected or rate-limited call was not charged, and keeps retry-after", () => {
		expect(classifyHttp(429, "slow down", "30")).toMatchObject({ charged: false, retryAfterS: 30 });
		expect(classifyHttp(401, "bad key").charged).toBe(false);
		expect(classifyHttp(404, "missing").charged).toBeUndefined();
	});

	it("reads retry-after as seconds or as an HTTP date", () => {
		const now = Date.parse("2026-12-10T12:00:00Z");
		expect(parseRetryAfter("12", now)).toBe(12);
		expect(parseRetryAfter("Thu, 10 Dec 2026 12:01:00 GMT", now)).toBe(60);
		expect(parseRetryAfter("soon", now)).toBeUndefined();
		expect(parseRetryAfter(null, now)).toBeUndefined();
	});
});

describe("toProviderError", () => {
	it("keeps the provider's own message for an HTTP failure", () => {
		const error = toProviderError(new HttpStatusError("Exa API error 429: busy", 429, "busy", "5"));
		expect(error).toMatchObject({ kind: "rate_limited", message: "Exa API error 429: busy", retryAfterS: 5 });
	});

	it("treats a connection that never opened as transient and not charged", () => {
		const err = Object.assign(new TypeError("fetch failed"), { cause: { code: "ENOTFOUND" } });
		expect(toProviderError(err)).toMatchObject({ kind: "transient", charged: false });
	});

	it("treats a timeout after sending as uncertain", () => {
		const error = toProviderError(new DOMException("timed out", "TimeoutError"));
		expect(error.kind).toBe("uncertain");
		expect(error.charged).toBeUndefined();
	});

	it("treats a broken socket mid-response as transient with an unknown charge", () => {
		const err = Object.assign(new TypeError("fetch failed"), { cause: { code: "UND_ERR_SOCKET" } });
		expect(toProviderError(err)).toMatchObject({ kind: "transient", charged: undefined });
	});
});

const spec = (id: string): ProviderSpec => ({
	id,
	name: id.toUpperCase(),
	tasks: ["search"],
	needsKey: false,
	quality: {},
	cacheable: true,
	quotaReset: { kind: "month" },
});

describe("runRoute", () => {
	let dir: string;
	let store: ReturnType<typeof createFileCooldownStore>;

	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), "web-access-route-"));
		store = createFileCooldownStore(() => join(dir, "state.json"));
	});

	afterEach(() => {
		vi.useRealTimers();
		rmSync(dir, { recursive: true, force: true });
	});

	const failing = (id: string, err: unknown): RouteStep<string> => ({
		spec: spec(id),
		call: async () => {
			throw err;
		},
	});
	const answering = (id: string, value: string, seen?: string[]): RouteStep<string> => ({
		spec: spec(id),
		call: async () => {
			seen?.push(id);
			return value;
		},
	});

	it("stops at not_found instead of asking the next provider", async () => {
		const seen: string[] = [];
		const route = [failing("a", new HttpStatusError("A error 404", 404, "no such page")), answering("b", "B", seen)];

		const error = await runRoute(route, { store }).catch((err: unknown) => err);

		expect(error).toBeInstanceOf(RouteError);
		expect(error).toMatchObject({ reason: "stopped", message: "A error 404" });
		expect(seen).toEqual([]);
	});

	it("stops at invalid too", async () => {
		const seen: string[] = [];
		const route = [failing("a", new HttpStatusError("A error 400", 400, "bad query")), answering("b", "B", seen)];

		await expect(runRoute(route, { store })).rejects.toMatchObject({ reason: "stopped" });
		expect(seen).toEqual([]);
	});

	it("passes an empty answer on, and returns the last empty one when nobody does better", async () => {
		const isEmpty = (value: string) => value === "";

		const better = await runRoute([answering("a", ""), answering("b", "B")], { store, isEmpty });
		const none = await runRoute([answering("a", ""), answering("b", "")], { store, isEmpty });

		expect(better).toMatchObject({ value: "B", spec: { id: "b" } });
		expect(better.attempts.map((a) => a.outcome)).toEqual(["empty", "ok"]);
		expect(none).toMatchObject({ value: "", spec: { id: "b" } });
	});

	it("gives each attempt what is left of the deadline and stops when it runs out", async () => {
		const limits: Array<number | undefined> = [];
		const slow: RouteStep<string> = {
			spec: spec("a"),
			timeoutMs: 60_000,
			call: async (limit) => {
				limits.push(limit);
				await new Promise((resolve) => setTimeout(resolve, 250));
				throw new HttpStatusError("A error 503", 503, "");
			},
		};
		const next: RouteStep<string> = {
			spec: spec("b"),
			call: async (limit) => {
				limits.push(limit);
				return "B";
			},
		};

		await expect(runRoute([slow, next], { store, deadlineMs: 300 })).rejects.toMatchObject({ reason: "deadline" });
		expect(limits).toHaveLength(1);
		expect(limits[0]).toBeLessThanOrEqual(300);
	});

	it("cools a rate-limited provider down for retry-after, but never longer than an hour", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
		const now = Date.now();

		await runRoute(
			[failing("a", new HttpStatusError("A 429", 429, "You have exceeded your rate limit", "10")), answering("b", "B")],
			{ store },
		);
		await runRoute([failing("c", new HttpStatusError("C 429", 429, "slow down", "7776000")), answering("b", "B")], {
			store,
		});

		expect(store.get("a", now)).toMatchObject({ kind: "rate_limited", until: now + 10_000 });
		expect(store.get("c", now)).toMatchObject({ kind: "rate_limited", until: now + 60 * 60 * 1000 });
	});

	it("waits at most an hour when a keyless call reports an exhausted quota without a reset", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
		const now = Date.now();

		await runRoute([failing("a", new HttpStatusError("A 429", 429, "free quota used up")), answering("b", "B")], {
			store,
		});

		const cooldown = store.get("a", now);
		expect(cooldown?.kind).toBe("quota_exhausted");
		expect(cooldown?.until).toBeLessThanOrEqual(now + 60 * 60 * 1000);
	});

	it("waits for retry-after when a keyed provider's per-minute quota runs out", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
		const now = Date.now();
		const keyed: RouteStep<string> = {
			...failing("a", new HttpStatusError("A 429", 429, "Quota exceeded per minute", "10")),
			credential: async () => "key-a",
		};

		await runRoute([keyed, answering("b", "B")], { store });

		expect(store.get("a", now)).toMatchObject({ kind: "quota_exhausted", until: now + 10_000 });
	});

	it("names every cooling provider when all are skipped", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
		await runRoute([failing("a", new HttpStatusError("A 429", 429, "")), answering("b", "B")], { store });
		// A keyed provider: keyless quota errors wait at most an hour instead of the month reset.
		const keyB = async () => "key-b";
		await runRoute([{ ...failing("b", new HttpStatusError("B 402", 402, "pay")), credential: keyB }], { store }).catch(
			() => {},
		);

		const error = await runRoute([answering("a", "A"), { ...answering("b", "B"), credential: keyB }], { store }).catch(
			(err: unknown) => err,
		);

		expect(error).toMatchObject({ reason: "all_skipped" });
		expect((error as Error).message).toBe(
			"No provider available: A cooling down until 2026-12-10T12:01:00Z (rate limited: A 429) | " +
				"B cooling down until 2027-01-01T00:00:00Z (quota exhausted: B 402)",
		);
	});
});
