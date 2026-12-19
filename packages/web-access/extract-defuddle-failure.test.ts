import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { setConfigPathForTests } from "./config.js";
import { extractContent } from "./extract.js";

// When its markdown conversion fails, Defuddle logs the error after parsing has finished and returns
// the page's HTML behind this notice. The delay lets two extractions overlap inside Defuddle.
vi.mock("defuddle/node", () => ({
	Defuddle: async () => {
		await new Promise((resolve) => setTimeout(resolve, 50));
		// biome-ignore lint/suspicious/noConsole: stands in for Defuddle's own logging.
		console.error("Error converting HTML to Markdown:", new Error("boom"));
		// biome-ignore lint/suspicious/noConsole: stands in for Defuddle's own logging.
		console.log("Problematic content:", "<div>...");
		// biome-ignore lint/suspicious/noConsole: stands in for Defuddle's own logging.
		console.warn("Defuddle warning");
		return {
			title: "",
			content: `Partial conversion completed with errors. Original HTML:\n\n\`\`\`html\n<div>${"x".repeat(5000)}</div>\n\`\`\``,
		};
	},
}));

let configDir: string;
beforeAll(() => {
	configDir = mkdtempSync(join(tmpdir(), "web-access-defuddle-config-"));
	const configPath = join(configDir, "web-search.json");
	writeFileSync(configPath, JSON.stringify({ ssrf: { allowRanges: ["127.0.0.0/8"] } }));
	setConfigPathForTests(configPath);
});
afterAll(() => {
	setConfigPathForTests(null);
	rmSync(configDir, { recursive: true, force: true });
});

describe("Defuddle markdown conversion failure", () => {
	it("keeps Readability's result and prints nothing when Defuddle returns HTML after logging", async () => {
		const cards = Array.from(
			{ length: 24 },
			(_, i) =>
				`<a class="card" href="/widgets/w${i}"><div><h3>Widget ${i}</h3><p>Widget ${i} is a clickable block that starts an action such as sending a message or sharing a file.</p></div></a>`,
		).join("\n");
		const intro = "This catalog lists every widget in the toolkit, grouped by what it does. ".repeat(8);
		const html = `<!doctype html><html><head><title>Widget catalog</title></head><body><main><h1>Widget catalog</h1><p>${intro}</p><div class="grid">${cards}</div></main></body></html>`;
		const server = createServer((_request, response) => {
			response.setHeader("content-type", "text/html");
			response.end(html);
		});
		await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
		const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
		const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
		try {
			const address = server.address();
			if (!address || typeof address === "string") throw new Error("Expected a TCP address");
			const url = `http://127.0.0.1:${address.port}/catalog`;
			const result = await extractContent(url);
			expect(result.error).toBeNull();
			expect(result.content).toContain("This catalog lists every widget");
			expect(result.content).not.toContain("Partial conversion");
			expect(result.content).not.toContain("<div>");

			// Each overlapping call must leave the console as it found it, and print nothing.
			await Promise.all([extractContent(url), extractContent(url), extractContent(url)]);
			expect(errorSpy).not.toHaveBeenCalled();
			expect(logSpy).not.toHaveBeenCalled();
			expect(warnSpy).not.toHaveBeenCalled();
			// biome-ignore lint/suspicious/noConsole: checks that the console was handed back after Defuddle.
			expect([console.error, console.log, console.warn]).toEqual([errorSpy, logSpy, warnSpy]);
		} finally {
			errorSpy.mockRestore();
			logSpy.mockRestore();
			warnSpy.mockRestore();
			await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
		}
	});
});
