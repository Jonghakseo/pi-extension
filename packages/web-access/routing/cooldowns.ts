/**
 * Per-provider cooldowns shared by every Pi process on this machine (the main session,
 * subagents, task workers, the CLI), kept in `~/.pi/web-access/state.json`.
 *
 * Cooldown rules follow freescraperapi `engine.py` / `store.py`
 * (https://github.com/Atipico1/freescraperapi, commit 4012b5a), MIT License,
 * Copyright (c) 2026 Seongil Park.
 *
 * A plain JSON file rather than SQLite: a cooldown is advice, not accounting. Writes go to
 * a temporary file that is renamed over the old one, so a reader never sees a torn file;
 * two processes writing at once can lose one entry, which costs one extra provider call.
 * The quota ledger, which must not lose updates, is where SQLite comes in.
 */
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { getWebSearchConfigDir } from "../config.js";
import type { ErrorKind } from "../providers/base.js";

export interface Cooldown {
	/** Epoch ms when the provider may be tried again. */
	until: number;
	kind: ErrorKind;
	/** Why, in words the model and the user can read. */
	reason: string;
	/**
	 * Fingerprint of the credential the provider rejected or ran out on; null when the call
	 * had none. When present, the cooldown only holds while the same credential is in use,
	 * so a new key or a fresh `/login` is tried right away.
	 */
	credential?: string | null;
}

export interface CooldownStore {
	get(providerId: string, now: number): Cooldown | undefined;
	set(providerId: string, cooldown: Cooldown): void;
}

interface StoredCooldown {
	until: string;
	kind: ErrorKind;
	reason: string;
	credential?: string | null;
}

interface StateFile {
	version: 1;
	cooldowns: Record<string, StoredCooldown>;
}

export function defaultStatePath(): string {
	return join(getWebSearchConfigDir(), "web-access", "state.json");
}

function readState(path: string): StateFile {
	let raw: string;
	try {
		raw = readFileSync(path, "utf-8");
	} catch {
		return { version: 1, cooldowns: {} };
	}
	try {
		const parsed = JSON.parse(raw) as Partial<StateFile>;
		const cooldowns = parsed?.cooldowns && typeof parsed.cooldowns === "object" ? parsed.cooldowns : {};
		return { version: 1, cooldowns };
	} catch {
		// A damaged file only loses cooldowns; the next write replaces it.
		return { version: 1, cooldowns: {} };
	}
}

function parseStored(entry: StoredCooldown | undefined): Cooldown | undefined {
	if (!entry || typeof entry !== "object" || typeof entry.until !== "string") return undefined;
	const until = Date.parse(entry.until);
	if (Number.isNaN(until)) return undefined;
	return {
		until,
		kind: entry.kind,
		reason: typeof entry.reason === "string" ? entry.reason : entry.kind,
		...(entry.credential !== undefined ? { credential: entry.credential } : {}),
	};
}

function writeAtomically(path: string, state: StateFile): void {
	mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
	const tmp = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
	try {
		writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
		renameSync(tmp, path);
	} catch (err) {
		rmSync(tmp, { force: true });
		throw err;
	}
}

/** File-backed store. `path` is resolved on every call so tests can move the config dir. */
export function createFileCooldownStore(path: () => string = defaultStatePath): CooldownStore {
	return {
		get(providerId, now) {
			const cooldown = parseStored(readState(path()).cooldowns[providerId]);
			return cooldown && cooldown.until > now ? cooldown : undefined;
		},
		set(providerId, cooldown) {
			const file = path();
			// Re-read right before writing so entries other processes added survive.
			const state = readState(file);
			const now = Date.now();
			for (const [id, entry] of Object.entries(state.cooldowns)) {
				const parsed = parseStored(entry);
				if (!parsed || parsed.until <= now) delete state.cooldowns[id];
			}
			state.cooldowns[providerId] = {
				until: new Date(cooldown.until).toISOString(),
				kind: cooldown.kind,
				reason: cooldown.reason,
				...(cooldown.credential !== undefined ? { credential: cooldown.credential } : {}),
			};
			try {
				writeAtomically(file, state);
			} catch {
				// An unwritable state dir must not fail the search; the cooldown is just not remembered.
			}
		},
	};
}
