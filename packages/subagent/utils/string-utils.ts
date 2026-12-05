/** Collapses runs of spaces, tabs, and newlines into one space and trims. A non-string becomes "". */
export function normalizeWhitespace(raw: unknown): string {
	if (typeof raw !== "string") return "";
	return raw.replace(/\s+/g, " ").trim();
}
