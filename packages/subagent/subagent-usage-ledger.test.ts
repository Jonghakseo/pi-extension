/** biome-ignore-all lint/suspicious/noExplicitAny: tests exercise dynamic subprocess JSON events. */
import { EventEmitter } from "node:events";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { Message } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentConfig } from "./agents.ts";
import { runSingleAgent } from "./runner.ts";
import type { SingleResult, SubagentDetails } from "./types.ts";
import { createSubagentUsageSink, SUBAGENT_USAGE_KIND } from "./usage-ledger.ts";

const spawnMock = vi.hoisted(() => vi.fn());
vi.mock("node:child_process", async (importOriginal) => ({
	...(await importOriginal<typeof import("node:child_process")>()),
	spawn: (...args: unknown[]) => spawnMock(...args),
}));

const usage = {
	input: 120,
	output: 30,
	cacheRead: 400,
	cacheWrite: 10,
	totalTokens: 560,
	cost: { input: 0.1, output: 0.2, cacheRead: 0.01, cacheWrite: 0.02, total: 0.33 },
};
const assistant = (text: string): Message =>
	({
		role: "assistant",
		api: "anthropic-messages",
		provider: "anthropic",
		model: "claude-test",
		content: [{ type: "text", text }],
		stopReason: "stop",
		timestamp: Date.now(),
		usage,
	}) as Message;
const user: Message = { role: "user", content: "hi", timestamp: Date.now() } as Message;

const fakePi = (appendUsage?: (record: unknown) => void) =>
	(appendUsage ? { appendUsage } : {}) as unknown as ExtensionAPI;

describe("createSubagentUsageSink", () => {
	it("returns undefined on hosts without appendUsage (Pi before 1.8.0)", () => {
		expect(createSubagentUsageSink(fakePi(), "worker")).toBeUndefined();
	});

	it("records each assistant message's usage under the subagent kind with the agent as note", () => {
		const appendUsage = vi.fn();
		const sink = createSubagentUsageSink(fakePi(appendUsage), "explorer");
		sink?.(user);
		sink?.(assistant("done"));
		expect(appendUsage).toHaveBeenCalledTimes(1);
		expect(appendUsage).toHaveBeenCalledWith({
			kind: SUBAGENT_USAGE_KIND,
			provider: "anthropic",
			model: "claude-test",
			usage,
			note: "explorer",
		});
	});

	it("skips usage once the parent session is gone and never throws into the run", () => {
		let active = true;
		const appendUsage = vi.fn(() => {
			throw new Error("stale extension context");
		});
		const sink = createSubagentUsageSink(fakePi(appendUsage), "worker", () => active);
		expect(() => sink?.(assistant("a"))).not.toThrow();
		active = false;
		sink?.(assistant("b"));
		expect(appendUsage).toHaveBeenCalledTimes(1);
	});
});

describe("runSingleAgent onAssistantMessage", () => {
	let tmpDir: string;
	beforeEach(() => {
		spawnMock.mockReset();
		tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-usage-ledger-"));
	});
	afterEach(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

	it("hands every finished assistant message from the child to the sink", async () => {
		const proc = Object.assign(new EventEmitter(), {
			stdout: new EventEmitter(),
			stderr: new EventEmitter(),
			exitCode: null as number | null,
			kill: vi.fn(() => true),
		});
		spawnMock.mockReturnValue(proc);
		const seen: Message[] = [];
		const agent: AgentConfig = {
			name: "worker",
			description: "",
			systemPrompt: "",
			source: "user",
			filePath: "/tmp/worker.md",
		};
		const makeDetails = (results: SingleResult[]): SubagentDetails => ({
			mode: "single",
			inheritMainContext: false,
			projectAgentsDir: null,
			results,
		});
		const promise = runSingleAgent(tmpDir, [agent], "worker", "task", undefined, undefined, undefined, makeDetails, {
			onAssistantMessage: (message) => seen.push(message),
		});
		await vi.waitFor(() => expect(spawnMock).toHaveBeenCalled());
		const emit = (event: object) => proc.stdout.emit("data", Buffer.from(`${JSON.stringify(event)}\n`));
		const first = assistant("step");
		const last = assistant("final");
		emit({ type: "message_end", message: user });
		emit({ type: "message_end", message: first });
		emit({ type: "message_end", message: last });
		emit({ type: "agent_end", messages: [first, last] });
		proc.exitCode = 0;
		proc.emit("exit", 0, null);
		proc.emit("close", 0, null);
		const result = await promise;
		expect(seen.map((m) => (m as any).content[0].text)).toEqual(["step", "final"]);
		expect(result.usage.cost).toBeCloseTo(0.66);
	});
});
