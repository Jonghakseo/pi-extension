import { describe, expect, it } from "vitest";
import {
	formatDuration,
	formatDurationBetween,
	formatElapsedSince,
	formatReplayTime,
	parseDateSafely,
} from "./time-utils.js";

// ─── formatDuration (existing) ───────────────────────────────────────────────

describe("formatDuration", () => {
	it("returns 0초 for 0ms", () => {
		expect(formatDuration(0)).toBe("0s");
	});

	it("returns seconds only for < 1 min", () => {
		expect(formatDuration(5000)).toBe("5s");
		expect(formatDuration(59999)).toBe("59s");
	});

	it("returns minutes and seconds", () => {
		expect(formatDuration(60000)).toBe("1m 0s");
		expect(formatDuration(90000)).toBe("1m 30s");
	});

	it("returns hours, minutes, seconds", () => {
		expect(formatDuration(3661000)).toBe("1h 1m 1s");
		expect(formatDuration(7200000)).toBe("2h 0m 0s");
	});

	it("handles NaN as 0", () => {
		expect(formatDuration(NaN)).toBe("0s");
	});

	it("handles Infinity as 0", () => {
		expect(formatDuration(Infinity)).toBe("0s");
	});

	it("handles negative as 0", () => {
		expect(formatDuration(-5000)).toBe("0s");
	});
});

// ─── formatDurationBetween ───────────────────────────────────────────────────

describe("formatDurationBetween", () => {
	it("calculates duration between two timestamps", () => {
		const start = new Date("2026-01-01T00:00:00Z");
		const end = new Date("2026-01-01T00:01:30Z");
		expect(formatDurationBetween(start, end)).toBe("1m 30s");
	});

	it("handles numbers", () => {
		expect(formatDurationBetween(1000, 6000)).toBe("5s");
	});

	it("returns 0초 when end <= start", () => {
		expect(formatDurationBetween(5000, 1000)).toBe("0s");
	});
});

// ─── formatElapsedSince ──────────────────────────────────────────────────────

describe("formatElapsedSince", () => {
	it("calculates elapsed from a fixed now", () => {
		const startedAt = 1000;
		const now = 11000;
		expect(formatElapsedSince(startedAt, now)).toBe("10s");
	});

	it("returns 0초 for future startedAt", () => {
		expect(formatElapsedSince(10000, 5000)).toBe("0s");
	});
});

// ─── parseDateSafely ─────────────────────────────────────────────────────────

describe("parseDateSafely", () => {
	it("parses numeric timestamp", () => {
		const ts = Date.now();
		const result = parseDateSafely(ts);
		expect(result.getTime()).toBe(ts);
	});

	it("parses ISO string", () => {
		const result = parseDateSafely("2026-01-01T00:00:00Z");
		expect(result.getFullYear()).toBe(2026);
	});

	it("returns now for invalid input", () => {
		const before = Date.now();
		const result = parseDateSafely("not-a-date");
		expect(result.getTime()).toBeGreaterThanOrEqual(before - 100);
	});

	it("returns now for null", () => {
		const before = Date.now();
		const result = parseDateSafely(null);
		expect(result.getTime()).toBeGreaterThanOrEqual(before - 100);
	});

	it("returns now for undefined", () => {
		const before = Date.now();
		const result = parseDateSafely(undefined);
		expect(result.getTime()).toBeGreaterThanOrEqual(before - 100);
	});
});

// ─── formatReplayTime ────────────────────────────────────────────────────────

describe("formatReplayTime", () => {
	it("formats a date to time string", () => {
		const d = new Date("2026-01-01T14:05:30Z");
		const result = formatReplayTime(d);
		// Locale-dependent, just check format
		expect(result).toMatch(/\d{2}:\d{2}:\d{2}/);
	});
});
