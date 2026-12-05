import { describe, expect, it } from "vitest";
import { normalizeWhitespace } from "./string-utils.ts";

// ── normalizeWhitespace ──────────────────────────────────────────────────────

describe("normalizeWhitespace", () => {
	it("should collapse whitespace", () => {
		expect(normalizeWhitespace("  hello   world  ")).toBe("hello world");
	});

	it("should handle newlines and tabs", () => {
		expect(normalizeWhitespace("hello\n\tworld")).toBe("hello world");
	});

	it("should return empty for non-string", () => {
		expect(normalizeWhitespace(null)).toBe("");
		expect(normalizeWhitespace(undefined)).toBe("");
		expect(normalizeWhitespace(42)).toBe("");
	});

	it("should handle empty string", () => {
		expect(normalizeWhitespace("")).toBe("");
	});

	it("should handle Korean text", () => {
		expect(normalizeWhitespace("  안녕   하세요  ")).toBe("안녕 하세요");
	});
});
