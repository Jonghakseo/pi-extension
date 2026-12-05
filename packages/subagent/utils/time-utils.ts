// Vendored from shared personal-extension utilities as a self-contained copy.
// Maintained independently within this package.
/**
 * Shared time formatting helpers.
 *
 * Standard duration format: h/m/s (e.g. "1h 2m 3s", "4m 5s", "12s").
 */

// ─── Internal Helpers ────────────────────────────────────────────────────────

function toSafeMs(value: number): number {
	if (!Number.isFinite(value)) return 0;
	return Math.max(0, Math.floor(value));
}

// ─── Existing Functions ──────────────────────────────────────────────────────

export function formatDuration(ms: number): string {
	const totalSeconds = Math.floor(toSafeMs(ms) / 1000);
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;

	if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
	if (minutes > 0) return `${minutes}m ${seconds}s`;
	return `${seconds}s`;
}

export function formatDurationBetween(start: Date | number, end: Date | number): string {
	const startMs = start instanceof Date ? start.getTime() : start;
	const endMs = end instanceof Date ? end.getTime() : end;
	return formatDuration(toSafeMs(endMs - startMs));
}

export function formatElapsedSince(startedAt: number, now = Date.now()): string {
	return formatDuration(toSafeMs(now - startedAt));
}

// ─── Delay / Duration Conversion ─────────────────────────────────────────────

// ─── Session Replay Time (from subagent/replay.ts) ───────────────────────────

/** Safely parse a date value (number or string) into a Date, falling back to now. */
export function parseDateSafely(raw: unknown): Date {
	if (typeof raw === "number") {
		const d = new Date(raw);
		if (!Number.isNaN(d.getTime())) return d;
	}
	if (typeof raw === "string") {
		const d = new Date(raw);
		if (!Number.isNaN(d.getTime())) return d;
	}
	return new Date();
}

/** Format a Date as a compact time string, e.g. "14:05:30". */
export function formatReplayTime(date: Date): string {
	return date.toLocaleTimeString([], {
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
	});
}

// ─── Epoch Conversion (from github-overlay.ts) ───────────────────────────────
