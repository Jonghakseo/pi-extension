/** biome-ignore-all lint/suspicious/noExplicitAny: persisted JSONL entries are dynamic runtime data. */
import * as fs from "node:fs";
import type { Message } from "@earendil-works/pi-ai";

export interface CompletionMarker {
	exitCode: number;
	stopReason?: string;
	runtime?: string;
	timestamp?: number;
}

export interface PersistedSessionReadOptions {
	startOffset?: number;
}

export interface PersistedSessionSnapshot {
	messages: Message[];
	latestActivityAt?: number;
	finalOutput: string;
	terminalStopReason?: string;
	completionMarker?: CompletionMarker;
	isTerminal: boolean;
}

export interface DisplayTaskUpdateEntry {
	runId: number;
	task: string;
	displayTask: string;
	startedAt: number;
	updatedAt?: number;
}

function parseTimestamp(raw: unknown): number | undefined {
	if (typeof raw === "number" && Number.isFinite(raw)) return raw;
	if (typeof raw === "string") {
		const parsed = Date.parse(raw);
		if (!Number.isNaN(parsed)) return parsed;
	}
	return undefined;
}

function extractFinalOutput(messages: Message[]): string {
	for (let i = messages.length - 1; i >= 0; i--) {
		const msg = messages[i];
		if (msg.role !== "assistant") continue;
		for (const part of msg.content) {
			if (part.type === "text" && part.text) return part.text;
		}
	}
	for (let i = messages.length - 1; i >= 0; i--) {
		const msg = messages[i];
		if (msg.role !== "assistant") continue;
		for (const part of msg.content) {
			if (part.type === "thinking" && part.thinking) return part.thinking;
		}
	}
	return "";
}

export function getSessionFileMtimeMs(sessionFile?: string): number | undefined {
	if (!sessionFile) return undefined;
	try {
		return fs.statSync(sessionFile).mtimeMs;
	} catch {
		return undefined;
	}
}

export function getSessionFileSize(sessionFile?: string): number {
	if (!sessionFile) return 0;
	try {
		return fs.statSync(sessionFile).size;
	} catch {
		return 0;
	}
}

/**
 * Id of the last entry of a Pi session file, or undefined when the file is missing or Pi has written no entry yet.
 *
 * Pi reopens a session at its last line and walks `parentId` back from there. A line appended here without an id or
 * without a parent was that last line whenever Pi wrote nothing after it, and the reopened session then had no
 * conversation at all. Lines written outside Pi are therefore chained to the entry before them.
 */
function lastSessionEntryId(sessionFile: string): string | undefined {
	let fd: number | undefined;
	try {
		fd = fs.openSync(sessionFile, "r");
		let end = fs.fstatSync(fd).size;
		let tail: Buffer = Buffer.alloc(0);
		// One line can be megabytes (an image, a long tool result), so the window doubles instead of growing by a step.
		let window = 64 * 1024;
		while (end > 0) {
			const start = Math.max(0, end - window);
			const chunk = Buffer.alloc(end - start);
			fs.readSync(fd, chunk, 0, chunk.length, start);
			tail = Buffer.concat([chunk, tail]);
			end = start;
			window *= 2;
			const lines = tail.toString("utf8").split("\n");
			// The first line is cut off unless the window reached the start of the file.
			for (let index = lines.length - 1; index >= (start > 0 ? 1 : 0); index--) {
				const line = lines[index].trim();
				if (!line) continue;
				try {
					const entry = JSON.parse(line) as any;
					// The header's id names the session, not an entry of its tree.
					if (entry?.type !== "session" && typeof entry?.id === "string" && entry.id) return entry.id;
				} catch {
					// Pi skips a malformed line too.
				}
			}
		}
		return undefined;
	} catch {
		return undefined;
	} finally {
		if (fd !== undefined) {
			try {
				fs.closeSync(fd);
			} catch {
				// best effort only
			}
		}
	}
}

function entryIdSuffix(): string {
	return Math.random().toString(16).slice(2, 10);
}

export function appendCompletionMarker(sessionFile: string | undefined, marker: CompletionMarker): void {
	if (!sessionFile) return;
	// A child that never wrote its session still gets a marker, so the run reads as finished. With a session, the
	// marker joins its tree: `subagent continue` starts Pi on this file again.
	const parentId = lastSessionEntryId(sessionFile);
	const entry = {
		type: "subagent_done",
		...(parentId ? { id: `subagent-done-${entryIdSuffix()}`, parentId } : {}),
		timestamp: marker.timestamp ?? Date.now(),
		exitCode: marker.exitCode,
		stopReason: marker.stopReason,
		runtime: marker.runtime,
	};
	try {
		fs.appendFileSync(sessionFile, `${JSON.stringify(entry)}\n`, "utf8");
	} catch {
		// best effort only
	}
}

export function appendDisplayTaskUpdate(sessionFile: string | undefined, update: DisplayTaskUpdateEntry): void {
	if (!sessionFile) return;
	// Pi creates a session file exclusively on its first write and fails if the file is already there, so nothing is
	// written before Pi has.
	const parentId = lastSessionEntryId(sessionFile);
	if (!parentId) return;
	const timestamp = new Date(update.updatedAt ?? Date.now()).toISOString();
	const entry = {
		type: "custom",
		customType: "subagent-display-task",
		data: {
			runId: update.runId,
			task: update.task,
			displayTask: update.displayTask,
			startedAt: update.startedAt,
			updatedAt: update.updatedAt ?? Date.now(),
		},
		id: `subagent-display-task-${update.runId}-${entryIdSuffix()}`,
		parentId,
		timestamp,
	};
	try {
		fs.appendFileSync(sessionFile, `${JSON.stringify(entry)}\n`, "utf8");
	} catch {
		// best effort only
	}
}

export function readPersistedSessionSnapshot(
	sessionFile?: string,
	options: PersistedSessionReadOptions = {},
): PersistedSessionSnapshot {
	if (!sessionFile || !fs.existsSync(sessionFile)) {
		return { messages: [], finalOutput: "", isTerminal: false };
	}

	let raw = "";
	try {
		const buffer = fs.readFileSync(sessionFile);
		const startOffset = Math.max(0, Math.min(options.startOffset ?? 0, buffer.length));
		raw = buffer.subarray(startOffset).toString("utf8");
	} catch {
		return { messages: [], finalOutput: "", isTerminal: false };
	}

	const messages: Message[] = [];
	let latestActivityAt: number | undefined;
	let terminalStopReason: string | undefined;
	let completionMarker: CompletionMarker | undefined;

	for (const line of raw.split(/\r?\n/)) {
		if (!line.trim()) continue;

		let entry: any;
		try {
			entry = JSON.parse(line);
		} catch {
			continue;
		}

		if (entry?.type === "subagent_done") {
			const markerTs = parseTimestamp(entry.timestamp);
			if (markerTs && (latestActivityAt == null || markerTs > latestActivityAt)) latestActivityAt = markerTs;
			completionMarker = {
				exitCode: typeof entry.exitCode === "number" ? entry.exitCode : 0,
				stopReason: typeof entry.stopReason === "string" ? entry.stopReason : undefined,
				runtime: typeof entry.runtime === "string" ? entry.runtime : undefined,
				timestamp: markerTs,
			};
			continue;
		}

		if (entry?.type !== "message" || !entry.message) continue;
		const message = entry.message as Message & { stopReason?: string; timestamp?: string | number };
		const role = (message as any).role;
		if (role !== "user" && role !== "assistant" && role !== "toolResult") continue;
		messages.push(message);

		const ts = parseTimestamp((message as any).timestamp ?? entry.timestamp);
		if (ts && (latestActivityAt == null || ts > latestActivityAt)) latestActivityAt = ts;

		if (role === "assistant") {
			const stopReason = typeof (message as any).stopReason === "string" ? (message as any).stopReason : undefined;
			if (stopReason && stopReason !== "toolUse") terminalStopReason = stopReason;
		}
	}

	const finalOutput = extractFinalOutput(messages);
	return {
		messages,
		latestActivityAt,
		finalOutput,
		terminalStopReason,
		completionMarker,
		isTerminal: !!completionMarker || !!terminalStopReason,
	};
}
