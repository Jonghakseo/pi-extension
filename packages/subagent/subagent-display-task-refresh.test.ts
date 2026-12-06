import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { summarizeSubagentDisplayTask } from "./display-task.ts";
import { refreshDisplayTaskInBackground } from "./run-utils.ts";
import { createStore } from "./store.ts";
import type { CommandRunState } from "./types.ts";

vi.mock("./display-task.js", async (importOriginal) => ({
	...(await importOriginal<typeof import("./display-task.ts")>()),
	summarizeSubagentDisplayTask: vi.fn(),
}));

const RAW_TASK = "read /tmp/context.md and follow the instructions";
const summarize = vi.mocked(summarizeSubagentDisplayTask);

let dir: string;
let sessionFile: string;

function setup(overrides: Partial<CommandRunState> = {}) {
	const store = createStore();
	const run: CommandRunState = {
		id: 7,
		agent: "worker",
		task: RAW_TASK,
		displayTask: "follow the instructions",
		status: "running",
		startedAt: 1_000,
		elapsedMs: 0,
		toolCalls: 0,
		lastLine: "",
		turnCount: 1,
		lastActivityAt: 1_000,
		...overrides,
	};
	store.globalLiveRuns.set(run.id, {
		runState: run,
		abortController: new AbortController(),
		originSessionFile: sessionFile,
	});
	return { store, run };
}

/** A registry whose method reads `this`, so a caller that detaches it without binding fails. */
function registry() {
	return {
		calls: 0,
		async getApiKeyAndHeaders() {
			this.calls++;
			return { ok: true, apiKey: "key" };
		},
	};
}

const context = () => ({ model: {} as never, modelRegistry: registry() });
// The origin session as Pi left it: the label is only written into a session file Pi has already created.
const SEED = `${JSON.stringify({ type: "session", version: 3, id: "session-1" })}\n${JSON.stringify({
	type: "message",
	id: "entry-1",
	parentId: null,
	message: { role: "user", content: "hi" },
})}\n`;
const history = () => fs.readFileSync(sessionFile, "utf8").slice(SEED.length);
const settle = () => new Promise((resolve) => setImmediate(resolve));

beforeEach(() => {
	dir = fs.mkdtempSync(path.join(os.tmpdir(), "subagent-display-task-"));
	sessionFile = path.join(dir, "session.jsonl");
	fs.writeFileSync(sessionFile, SEED);
	summarize.mockResolvedValue("Fix login bug");
});

afterEach(() => {
	fs.rmSync(dir, { recursive: true, force: true });
});

describe("refreshDisplayTaskInBackground", () => {
	it("applies the summary and records it in the origin session", async () => {
		const { store, run } = setup();
		refreshDisplayTaskInBackground(store, run, RAW_TASK, context());
		await settle();
		expect(run.displayTask).toBe("Fix login bug");
		const entry = JSON.parse(history().trim());
		expect(entry.customType).toBe("subagent-display-task");
		expect(entry.parentId).toBe("entry-1");
		expect(entry.data).toMatchObject({ runId: 7, task: RAW_TASK, displayTask: "Fix login bug", startedAt: 1_000 });
	});

	it("keeps the registry bound when it asks for credentials", async () => {
		const { store, run } = setup();
		const ctx = context();
		summarize.mockImplementation(async (_task, summaryCtx) => {
			await summaryCtx.modelRegistry?.getApiKeyAndHeaders({} as never);
			return "Fix login bug";
		});
		refreshDisplayTaskInBackground(store, run, RAW_TASK, ctx);
		await settle();
		expect(ctx.modelRegistry.calls).toBe(1);
		expect(run.displayTask).toBe("Fix login bug");
	});

	it("updates a humanOnly run without writing to the session history", async () => {
		const { store, run } = setup({ deliveryMode: "humanOnly" });
		refreshDisplayTaskInBackground(store, run, RAW_TASK, context());
		await settle();
		expect(run.displayTask).toBe("Fix login bug");
		expect(history()).toBe("");
	});

	it("records a humanOnly run when the caller asks for it", async () => {
		const { store, run } = setup({ deliveryMode: "humanOnly" });
		refreshDisplayTaskInBackground(store, run, RAW_TASK, context(), { recordHumanOnly: true });
		await settle();
		expect(run.displayTask).toBe("Fix login bug");
		expect(JSON.parse(history().trim()).data).toMatchObject({ runId: 7, displayTask: "Fix login bug" });
	});

	it("drops a summary that arrives after the run was relaunched, removed, or the store disposed", async () => {
		const relaunched = setup();
		refreshDisplayTaskInBackground(relaunched.store, relaunched.run, RAW_TASK, context());
		relaunched.run.startedAt = 2_000;

		const removed = setup();
		refreshDisplayTaskInBackground(removed.store, removed.run, RAW_TASK, context());
		removed.run.removed = true;

		const disposed = setup();
		refreshDisplayTaskInBackground(disposed.store, disposed.run, RAW_TASK, context());
		disposed.store.disposed = true;

		await settle();
		for (const { run } of [relaunched, removed, disposed]) expect(run.displayTask).toBe("follow the instructions");
		expect(history()).toBe("");
	});

	it("does not ask for a summary without a model, a registry, or a reason to summarize", async () => {
		const { store, run } = setup();
		refreshDisplayTaskInBackground(store, run, RAW_TASK, undefined);
		refreshDisplayTaskInBackground(store, run, RAW_TASK, { modelRegistry: registry() });
		refreshDisplayTaskInBackground(store, run, RAW_TASK, { model: {} as never });
		const clean = setup({ task: "Fix login bug", displayTask: "Fix login bug" });
		refreshDisplayTaskInBackground(clean.store, clean.run, "Fix login bug", context());
		await settle();
		expect(summarize).not.toHaveBeenCalled();
	});

	it("leaves the fallback label when the summary request fails", async () => {
		const { store, run } = setup();
		summarize.mockRejectedValue(new Error("offline"));
		refreshDisplayTaskInBackground(store, run, RAW_TASK, context());
		await settle();
		expect(run.displayTask).toBe("follow the instructions");
	});
});
