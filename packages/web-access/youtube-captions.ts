/**
 * Keeps caption requests to YouTube few and spaced out.
 *
 * YouTube answers a network that asks for captions too often with HTTP 429 and Google's
 * "automated queries" page, and then refuses every caption request from it for hours
 * (other YouTube requests keep working). Requests sent during the block may keep it going.
 * So transcripts are cached, caption requests are spaced and capped per hour, and after a
 * 429 they pause for an hour, doubling up to 12 hours while the block lasts.
 *
 * The pause and the request log live in `~/.pi/web-access/youtube-captions.json`, shared by
 * every Pi process on the machine. Like the provider cooldowns next to it, it is advice, not
 * accounting: two processes writing at once can lose one entry.
 */
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { getWebSearchConfigDir } from "./config.js";

interface CaptionLimits {
	/** Minimum time between two caption requests. */
	minIntervalMs: number;
	/** Most caption requests in any hour. */
	hourlyLimit: number;
	/** Pause after the first 429; it doubles with each further 429 up to `maxPauseMs`. */
	pauseMs: number;
	maxPauseMs: number;
}

const DEFAULT_LIMITS: CaptionLimits = {
	minIntervalMs: 10_000,
	hourlyLimit: 20,
	pauseMs: 60 * 60_000,
	maxPauseMs: 12 * 60 * 60_000,
};
const HOUR_MS = 60 * 60_000;
const CACHE_TTL_MS = 7 * 24 * HOUR_MS;
const CACHE_MAX_FILES = 200;

let limits = DEFAULT_LIMITS;

/** Shorter limits for tests; null restores the defaults. */
export function setCaptionLimitsForTests(overrides: Partial<CaptionLimits> | null): void {
	limits = overrides ? { ...DEFAULT_LIMITS, ...overrides } : DEFAULT_LIMITS;
}

interface CaptionState {
	version: 1;
	/** ISO time until which no caption request is sent. */
	pausedUntil?: string;
	/** 429s in a row; resets after a successful request. */
	strikes: number;
	/** ISO times of caption requests in the last hour, oldest first. */
	requests: string[];
}

function statePath(): string {
	return join(getWebSearchConfigDir(), "web-access", "youtube-captions.json");
}

function readState(): CaptionState {
	try {
		const parsed = JSON.parse(readFileSync(statePath(), "utf-8")) as Partial<CaptionState>;
		return {
			version: 1,
			pausedUntil: typeof parsed.pausedUntil === "string" ? parsed.pausedUntil : undefined,
			strikes: typeof parsed.strikes === "number" && parsed.strikes > 0 ? parsed.strikes : 0,
			requests: Array.isArray(parsed.requests) ? parsed.requests.filter((t) => typeof t === "string") : [],
		};
	} catch {
		// Missing or damaged: start clean; the next write replaces it.
		return { version: 1, strikes: 0, requests: [] };
	}
}

function writeState(state: CaptionState): void {
	const path = statePath();
	const tmp = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
	try {
		mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
		writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
		renameSync(tmp, path);
	} catch {
		// An unwritable state dir must not fail the fetch; the limits are just not remembered.
		rmSync(tmp, { force: true });
	}
}

function clock(ms: number): string {
	return new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

function hours(ms: number): string {
	const h = Math.round(ms / HOUR_MS);
	return h === 1 ? "1 hour" : `${h} hours`;
}

function pauseMessage(until: number, now: number): string {
	return `YouTube is blocking caption requests from this network (HTTP 429). Caption requests are paused until ${clock(until)} (${hours(until - now)} more) so the block can clear; use timestamp or frames to look at the video meanwhile.`;
}

/** The active pause as an error message, or null when caption requests may be sent. */
export function captionPauseError(now = Date.now()): string | null {
	const until = Date.parse(readState().pausedUntil ?? "");
	return until > now ? pauseMessage(until, now) : null;
}

let reservation: Promise<unknown> = Promise.resolve();

/**
 * Books the next caption request: how long to wait before sending it, or an error when
 * requests are paused or the hourly limit is used up. Bookings are taken one at a time,
 * so overlapping fetches in this process line up instead of sending together.
 */
export function reserveCaptionRequest(): Promise<{ waitMs: number } | { error: string }> {
	const booked = reservation.then(() => {
		const now = Date.now();
		const state = readState();
		const paused = Date.parse(state.pausedUntil ?? "");
		if (paused > now) return { error: pauseMessage(paused, now) };
		const recent = state.requests
			.map(Date.parse)
			.filter((t) => t > now - HOUR_MS)
			.sort((a, b) => a - b);
		if (recent.length >= limits.hourlyLimit) {
			const next = recent[recent.length - limits.hourlyLimit] + HOUR_MS;
			return {
				error: `Caption request limit reached: ${limits.hourlyLimit} in the last hour, kept low because YouTube blocks networks that ask too often. The next one can go at ${clock(next)}; use timestamp or frames to look at the video meanwhile.`,
			};
		}
		const last = recent.length > 0 ? Math.max(...recent) : 0;
		const sendAt = Math.max(now, last + limits.minIntervalMs);
		writeState({ ...state, requests: [...recent, sendAt].map((t) => new Date(t).toISOString()) });
		return { waitMs: sendAt - now };
	});
	reservation = booked.catch(() => {});
	return booked;
}

/** Records how a caption request ended. A 429 pauses requests; a success clears the strikes. */
export function recordCaptionOutcome(outcome: "ok" | "rate-limited", now = Date.now()): string | null {
	const state = readState();
	if (outcome === "ok") {
		if (state.strikes > 0) writeState({ ...state, strikes: 0 });
		return null;
	}
	const strikes = state.strikes + 1;
	const until = now + Math.min(limits.maxPauseMs, limits.pauseMs * 2 ** (strikes - 1));
	writeState({ ...state, strikes, pausedUntil: new Date(until).toISOString() });
	return pauseMessage(until, now);
}

// ─── Transcript cache ───────────────────────────────────────────────────────

export interface CachedTranscript {
	title: string;
	content: string;
	duration?: number;
}

function cacheDir(): string {
	return join(process.env.PI_WEB_ACCESS_CACHE_ROOT || getWebSearchConfigDir(), "youtube-transcripts");
}

function cachePath(videoId: string): string | null {
	return /^[A-Za-z0-9_-]{11}$/.test(videoId) ? join(cacheDir(), `${videoId}.json`) : null;
}

/** A transcript saved in the last 7 days, or null. */
export function readCachedTranscript(videoId: string, now = Date.now()): CachedTranscript | null {
	const path = cachePath(videoId);
	if (!path) return null;
	try {
		const entry = JSON.parse(readFileSync(path, "utf-8")) as Partial<CachedTranscript> & { savedAt?: number };
		if (typeof entry.savedAt !== "number" || now - entry.savedAt > CACHE_TTL_MS) return null;
		if (typeof entry.title !== "string" || typeof entry.content !== "string" || !entry.content) return null;
		return {
			title: entry.title,
			content: entry.content,
			...(typeof entry.duration === "number" ? { duration: entry.duration } : {}),
		};
	} catch {
		return null;
	}
}

/** Saves a transcript and drops entries older than 7 days or beyond the newest 200. */
export function writeCachedTranscript(videoId: string, transcript: CachedTranscript, now = Date.now()): void {
	const path = cachePath(videoId);
	if (!path) return;
	const dir = cacheDir();
	const tmp = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
	try {
		mkdirSync(dir, { recursive: true, mode: 0o700 });
		writeFileSync(tmp, JSON.stringify({ ...transcript, savedAt: now }), { mode: 0o600 });
		renameSync(tmp, path);
		const entries = readdirSync(dir)
			.filter((name) => name.endsWith(".json"))
			.map((name) => ({ path: join(dir, name), mtime: statSync(join(dir, name)).mtimeMs }))
			.sort((a, b) => b.mtime - a.mtime);
		for (const [index, entry] of entries.entries()) {
			if (index >= CACHE_MAX_FILES || now - entry.mtime > CACHE_TTL_MS) rmSync(entry.path, { force: true });
		}
	} catch {
		// The cache only saves requests; failing to write it must not fail the fetch.
		rmSync(tmp, { force: true });
	}
}
