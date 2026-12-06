import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { SessionManager } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { appendCompletionMarker, appendDisplayTaskUpdate, readPersistedSessionSnapshot } from "./persisted-session.ts";

// The extension writes two kinds of lines into Pi session files without going through Pi. Pi reopens a session at its
// last line and walks `parentId` back from there, so these tests reopen the file with Pi's own SessionManager and
// read the conversation back.

const usage = {
	input: 1,
	output: 1,
	cacheRead: 0,
	cacheWrite: 0,
	totalTokens: 2,
	cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
};

let dir: string;

beforeEach(() => {
	dir = fs.mkdtempSync(path.join(os.tmpdir(), "subagent-session-file-"));
});

afterEach(() => {
	fs.rmSync(dir, { recursive: true, force: true });
});

function sessionWithOneExchange(answer = "answer") {
	const session = SessionManager.create(dir, dir);
	session.appendMessage({ role: "user", content: [{ type: "text", text: "question" }], timestamp: Date.now() });
	session.appendMessage({
		role: "assistant",
		content: [{ type: "text", text: answer }],
		api: "test",
		provider: "test",
		model: "test",
		usage,
		stopReason: "stop",
		timestamp: Date.now(),
	});
	const file = session.getSessionFile();
	if (!file) throw new Error("Pi did not persist the session");
	return { session, file };
}

const roles = (session: SessionManager) => session.buildSessionContext().messages.map((message) => message.role);
const label = { runId: 7, task: "long task text", displayTask: "Short label", startedAt: 1 };

describe("display task updates in the origin session file", () => {
	it("keeps the conversation when the update is the last line of the session file", () => {
		const { file } = sessionWithOneExchange();

		appendDisplayTaskUpdate(file, label);

		const reopened = SessionManager.open(file, dir);
		expect(roles(reopened)).toEqual(["user", "assistant"]);
		// The restore path in commands.ts reads every entry, not only the active branch.
		expect(reopened.getEntries()).toContainEqual(
			expect.objectContaining({
				type: "custom",
				customType: "subagent-display-task",
				data: expect.objectContaining({ runId: 7, displayTask: "Short label" }),
			}),
		);
	});

	it("finds the entry to follow when the last line is far longer than one read", () => {
		// A long tool result or an image makes one line of megabytes; multi-byte text also splits across reads.
		const { file } = sessionWithOneExchange("가나다 ".repeat(120_000));
		expect(fs.statSync(file).size).toBeGreaterThan(1024 * 1024);

		appendDisplayTaskUpdate(file, label);

		expect(roles(SessionManager.open(file, dir))).toEqual(["user", "assistant"]);
	});

	it("keeps the conversation going when Pi writes after the update", () => {
		const { session, file } = sessionWithOneExchange();

		appendDisplayTaskUpdate(file, label);
		session.appendMessage({ role: "user", content: [{ type: "text", text: "next question" }], timestamp: Date.now() });

		expect(roles(SessionManager.open(file, dir))).toEqual(["user", "assistant", "user"]);
	});

	it("follows the entry before a completion marker written without an id", () => {
		const { file } = sessionWithOneExchange();
		fs.appendFileSync(file, `${JSON.stringify({ type: "subagent_done", timestamp: Date.now(), exitCode: 0 })}\n`);

		appendDisplayTaskUpdate(file, label);

		expect(roles(SessionManager.open(file, dir))).toEqual(["user", "assistant"]);
	});

	it("does not create a session file Pi has not written yet", () => {
		const file = path.join(dir, "not-written-yet.jsonl");

		appendDisplayTaskUpdate(file, label);

		// Pi creates the file exclusively on its first write and fails when something else made it first.
		expect(fs.existsSync(file)).toBe(false);
	});
});

describe("completion markers in the child session file", () => {
	it("lets a finished run be continued with its conversation after the marker", () => {
		const { file } = sessionWithOneExchange();

		appendCompletionMarker(file, { exitCode: 0, stopReason: "stop", runtime: "pi" });

		expect(readPersistedSessionSnapshot(file)).toMatchObject({
			isTerminal: true,
			completionMarker: { exitCode: 0, stopReason: "stop", runtime: "pi" },
		});
		// `subagent continue` starts Pi again on the same file.
		const continued = SessionManager.open(file, dir);
		expect(roles(continued)).toEqual(["user", "assistant"]);
		continued.appendMessage({ role: "user", content: [{ type: "text", text: "continue" }], timestamp: Date.now() });
		expect(roles(SessionManager.open(file, dir))).toEqual(["user", "assistant", "user"]);
	});

	it("still marks a run finished when its child never wrote a session file", () => {
		const file = path.join(dir, "child-died-early.jsonl");

		appendCompletionMarker(file, { exitCode: 1, stopReason: "error", runtime: "pi" });

		const [line] = fs.readFileSync(file, "utf8").trim().split("\n");
		expect(JSON.parse(line)).not.toHaveProperty("parentId");
		expect(readPersistedSessionSnapshot(file)).toMatchObject({
			isTerminal: true,
			completionMarker: { exitCode: 1, stopReason: "error" },
		});
	});
});
