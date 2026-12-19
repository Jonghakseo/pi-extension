import { execFileSync, spawnSync } from "node:child_process";
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setConfigPathForTests } from "./config.js";
import { extractContent, fetchAllContent } from "./extract.js";
import { setCaptionLimitsForTests } from "./youtube-captions.js";

// The SSRF guard blocks loopback, so the local test servers need an explicit exemption.
let configDir: string;
beforeAll(() => {
	configDir = mkdtempSync(join(tmpdir(), "web-access-extract-config-"));
	const configPath = join(configDir, "web-search.json");
	writeFileSync(configPath, JSON.stringify({ ssrf: { allowRanges: ["127.0.0.0/8"] } }));
	setConfigPathForTests(configPath);
});
afterAll(() => {
	setConfigPathForTests(null);
	rmSync(configDir, { recursive: true, force: true });
});

describe("web content without Gemini", () => {
	it("extracts a readable page from a local HTTP server", async () => {
		const server = createServer((_request, response) => {
			response.setHeader("content-type", "text/html");
			response.end(
				`<html><body><article><h1>Local article</h1>${"<p>Readable page content for extraction.</p>".repeat(35)}</article></body></html>`,
			);
		});
		await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
		try {
			const address = server.address();
			if (!address || typeof address === "string") throw new Error("Expected a TCP address");
			const result = await extractContent(`http://127.0.0.1:${address.port}/article`);
			expect(result.error).toBeNull();
			expect(result.content).toContain("Readable page content for extraction.");
		} finally {
			await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
		}
	});
});

describe("markdown-first content negotiation", () => {
	async function withServer(
		handler: Parameters<typeof createServer>[1],
		run: (url: string) => Promise<void>,
	): Promise<void> {
		const server = createServer(handler);
		await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
		try {
			const address = server.address();
			if (!address || typeof address === "string") throw new Error("Expected a TCP address");
			await run(`http://127.0.0.1:${address.port}/doc`);
		} finally {
			await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
		}
	}

	it("asks for text/markdown first and returns a markdown body untouched", async () => {
		const markdown = `# Negotiated title\n\n${"- keeps *markdown* syntax as is\n".repeat(30)}`;
		let accept = "";
		await withServer(
			(request, response) => {
				accept = String(request.headers.accept);
				response.setHeader("content-type", "text/markdown; charset=utf-8");
				response.end(markdown);
			},
			async (url) => {
				const result = await extractContent(url);
				expect(accept.startsWith("text/markdown")).toBe(true);
				expect(result.error).toBeNull();
				expect(result.title).toBe("Negotiated title");
				expect(result.content).toBe(markdown);
			},
		);
	});

	it("still reads HTML from servers that ignore the markdown preference", async () => {
		await withServer(
			(_request, response) => {
				response.setHeader("content-type", "text/html");
				response.end(
					`<html><body><article><h1>HTML only</h1>${"<p>Plain HTML paragraph for extraction.</p>".repeat(35)}</article></body></html>`,
				);
			},
			async (url) => {
				const result = await extractContent(url);
				expect(result.error).toBeNull();
				expect(result.content).toContain("Plain HTML paragraph for extraction.");
			},
		);
	});

	it("retries with a browser Accept header when negotiated markdown is a short stub", async () => {
		const accepts: string[] = [];
		await withServer(
			(request, response) => {
				const accept = String(request.headers.accept);
				accepts.push(accept);
				if (accept.startsWith("text/markdown")) {
					response.setHeader("content-type", "text/markdown");
					response.end("# Stub");
					return;
				}
				response.setHeader("content-type", "text/html");
				response.end(
					`<html><body><article><h1>Full page</h1>${"<p>Full HTML body after retry.</p>".repeat(35)}</article></body></html>`,
				);
			},
			async (url) => {
				const result = await extractContent(url);
				expect(accepts).toHaveLength(2);
				expect(accepts[1].startsWith("text/html")).toBe(true);
				expect(result.error).toBeNull();
				expect(result.content).toContain("Full HTML body after retry.");
			},
		);
	});
});

describe("pages Readability only partly extracts", () => {
	// The widget cards are links, so Readability's link-density rule drops them and keeps only the intro.
	const cards = Array.from(
		{ length: 24 },
		(_, i) =>
			`<a class="card" href="/widgets/w${i}"><div><h3>Widget ${i}</h3><p>Widget ${i} is a clickable block that starts an action such as sending a message or sharing a file.</p></div></a>`,
	).join("\n");
	const page = (main: string) =>
		`<!doctype html><html><head><title>Widget catalog</title></head><body><header><nav><a href="/">Home</a></nav></header><main>${main}</main><footer><a href="/privacy">Privacy</a></footer></body></html>`;

	async function extractServed(html: string) {
		const server = createServer((_request, response) => {
			response.setHeader("content-type", "text/html");
			response.end(html);
		});
		await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
		try {
			const address = server.address();
			if (!address || typeof address === "string") throw new Error("Expected a TCP address");
			return await extractContent(`http://127.0.0.1:${address.port}/catalog`);
		} finally {
			await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
		}
	}

	it("recovers the catalog when Readability keeps only the intro of a large page", async () => {
		const intro = "This catalog lists every widget in the toolkit, grouped by what it does. ".repeat(8);
		const result = await extractServed(page(`<h1>Widget catalog</h1><p>${intro}</p><div class="grid">${cards}</div>`));
		expect(result.error).toBeNull();
		expect(result.title).toBe("Widget catalog");
		expect(result.content).toContain("This catalog lists every widget");
		expect(result.content).toContain("Widget 0 is a clickable block");
		expect(result.content).toContain("Widget 23 is a clickable block");
	});

	it("turns a too-short Readability result into the full page instead of an error", async () => {
		// Readability keeps only the <article> (about 300 characters), under the 500-character floor.
		const intro =
			"Buttons, chips, cards, dialogs, menus, sliders, switches, tabs, and text fields, grouped by purpose. ".repeat(3);
		const result = await extractServed(
			page(`<article><h1>Widget catalog</h1><p>${intro}</p></article><div class="grid">${cards}</div>`),
		);
		expect(result.error).toBeNull();
		expect(result.content).toContain("Buttons, chips, cards");
		expect(result.content).toContain("Widget 23 is a clickable block");
	});

	it("keeps Readability's result when Defuddle finds only a little more", async () => {
		// The hidden block counts as visible text in the DOM, so coverage is about 0.25; Defuddle drops it and
		// adds only the three cards Readability left out (about 1.2 times the text).
		const article = Array.from(
			{ length: 6 },
			(_, i) =>
				`<p>Part ${i}: the harbour project began, as most do, with a survey of the old pier, the tides, and the silt around it. ${"Engineers measured, mapped, and compared every season of data. ".repeat(2)}</p>`,
		).join("");
		const fewCards = Array.from(
			{ length: 3 },
			(_, i) =>
				`<a class="card" href="/widgets/w${i}"><div><h3>Widget ${i}</h3><p>SIDEBAR-ONLY-IN-DEFUDDLE ${i} is a clickable block that starts an action such as sending a message.</p></div></a>`,
		).join("");
		const hidden = "Hidden newsletter signup copy that a reader never sees on the page. ".repeat(60);
		const result = await extractServed(
			page(
				`<article><h1>Harbour</h1>${article}<div class="grid">${fewCards}</div></article><div style="display:none"><span>${hidden}</span></div>`,
			),
		);
		expect(result.error).toBeNull();
		expect(result.content).toContain("Part 5: the harbour project began");
		expect(result.content).not.toContain("SIDEBAR-ONLY-IN-DEFUDDLE");
	});

	it("keeps Defuddle's console output away from Pi's screen, also when extractions overlap", async () => {
		const intro = "This catalog lists every widget in the toolkit, grouped by what it does. ".repeat(8);
		const html = page(`<h1>Widget catalog</h1><p>${intro}</p><div class="grid">${cards}</div>`).replace(
			"</head>",
			'<script type="application/ld+json">{ not json</script></head>',
		);
		const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
		try {
			const result = await extractServed(html);
			expect(result.content).toContain("Widget 23 is a clickable block");
			expect(errorSpy).not.toHaveBeenCalled();
			expect(logSpy).not.toHaveBeenCalled();

			await Promise.all([extractServed(html), extractServed(html)]);
			expect(errorSpy).not.toHaveBeenCalled();
			// biome-ignore lint/suspicious/noConsole: checks that the console was handed back after Defuddle.
			expect([console.error, console.log]).toEqual([errorSpy, logSpy]);
		} finally {
			errorSpy.mockRestore();
			logSpy.mockRestore();
		}
	});
});

describe("fetch mode raw", () => {
	async function withServer(
		handler: Parameters<typeof createServer>[1],
		run: (url: string) => Promise<void>,
	): Promise<void> {
		const server = createServer(handler);
		await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
		try {
			const address = server.address();
			if (!address || typeof address === "string") throw new Error("Expected a TCP address");
			await run(`http://127.0.0.1:${address.port}/data`);
		} finally {
			server.closeAllConnections();
			await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
		}
	}

	it("returns a JSON body untouched without asking for markdown", async () => {
		const body = `{\n  "name": "raw",\n  "items": [1, 2, 3]\n}`;
		let accept = "";
		await withServer(
			(request, response) => {
				accept = String(request.headers.accept);
				response.setHeader("content-type", "application/json");
				response.end(body);
			},
			async (url) => {
				const result = await extractContent(url, undefined, { mode: "raw" });
				expect(result.error).toBeNull();
				expect(result.content).toBe(body);
				expect(accept.startsWith("text/html")).toBe(true);
			},
		);
	});

	it("does not run Readability on an HTML response", async () => {
		const html = `<html><body><nav>menu</nav><article><p>short</p></article></body></html>`;
		await withServer(
			(_request, response) => {
				response.setHeader("content-type", "text/html; charset=utf-8");
				response.end(html);
			},
			async (url) => {
				const result = await extractContent(url, undefined, { mode: "raw" });
				expect(result.error).toBeNull();
				expect(result.content).toBe(html);
			},
		);
	});

	it("rejects binary content types with a clear error", async () => {
		await withServer(
			(_request, response) => {
				response.setHeader("content-type", "application/pdf");
				response.end("%PDF-1.4");
			},
			async (url) => {
				const result = await extractContent(url, undefined, { mode: "raw" });
				expect(result.error).toContain("Unsupported content type in raw mode: application/pdf");
				expect(result.content).toBe("");
			},
		);
	});

	it("rejects bodies over 5MB even without a content-length header", async () => {
		await withServer(
			(_request, response) => {
				response.setHeader("content-type", "text/plain");
				response.write(Buffer.alloc(3 * 1024 * 1024, "a"));
				response.end(Buffer.alloc(3 * 1024 * 1024, "a"));
			},
			async (url) => {
				const result = await extractContent(url, undefined, { mode: "raw" });
				expect(result.error).toContain("Response too large");
				expect(result.content).toBe("");
			},
		);
	});

	it("refuses non-http URLs instead of reading local files", async () => {
		const result = await extractContent("file:///etc/hosts", undefined, { mode: "raw" });
		expect(result.error).toContain("http(s)");
	});

	it("keeps an HTTP error status as an error while returning the body", async () => {
		await withServer(
			(_request, response) => {
				response.statusCode = 404;
				response.setHeader("content-type", "application/json");
				response.end('{"error":"missing"}');
			},
			async (url) => {
				const result = await extractContent(url, undefined, { mode: "raw" });
				expect(result.error).toContain("HTTP 404");
				expect(result.content).toBe('{"error":"missing"}');
			},
		);
	});
});

describe("inline data URI removal", () => {
	const payload = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
	const markdown = `# Page with image\n\n${"Some readable text. ".repeat(40)}\n\n![pixel](data:image/png;base64,${payload})\n`;

	async function withMarkdownServer(run: (url: string) => Promise<void>): Promise<void> {
		const server = createServer((_request, response) => {
			response.setHeader("content-type", "text/markdown");
			response.end(markdown);
		});
		await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
		try {
			const address = server.address();
			if (!address || typeof address === "string") throw new Error("Expected a TCP address");
			await run(`http://127.0.0.1:${address.port}/page`);
		} finally {
			await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
		}
	}

	it("replaces data URIs in fetched content with an omission marker", async () => {
		await withMarkdownServer(async (url) => {
			const [result] = await fetchAllContent([url]);
			expect(result.error).toBeNull();
			expect(result.content).toContain("![pixel](");
			expect(result.content).toContain("inline data URI omitted");
			expect(result.content).not.toContain(payload);
			expect(result.content).not.toMatch(/data:image/i);
		});
	});

	it("leaves raw mode bodies exactly as served", async () => {
		await withMarkdownServer(async (url) => {
			const [result] = await fetchAllContent([url], undefined, { mode: "raw" });
			expect(result.content).toBe(markdown);
		});
	});
});

describe("image URLs", () => {
	const pixelPng = Buffer.from(
		"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
		"base64",
	);

	async function serve(
		contentType: string,
		body: Buffer | string,
		run: (url: string) => Promise<void>,
		path = "/assets/picture",
	): Promise<void> {
		const server = createServer((_request, response) => {
			response.setHeader("content-type", contentType);
			response.end(body);
		});
		await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
		try {
			const address = server.address();
			if (!address || typeof address === "string") throw new Error("Expected a TCP address");
			await run(`http://127.0.0.1:${address.port}${path}`);
		} finally {
			await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
		}
	}

	it("returns a PNG as an image the model can see", async () => {
		await serve("Image/PNG", pixelPng, async (url) => {
			const result = await extractContent(url);
			expect(result.error).toBeNull();
			expect(result.title).toBe("picture");
			expect(result.content).toBe("Image fetched (1×1, image/png)");
			expect(result.thumbnail?.mimeType).toBe("image/png");
			expect(
				Buffer.from(result.thumbnail?.data ?? "", "base64")
					.subarray(1, 4)
					.toString(),
			).toBe("PNG");
		});
	});

	it("decodes a percent-encoded file name for the title", async () => {
		await serve(
			"image/png",
			pixelPng,
			async (url) => {
				const result = await extractContent(url);
				expect(result.error).toBeNull();
				expect(result.title).toBe("Rotating_earth_(large).png");
			},
			"/assets/Rotating_earth_%28large%29.png",
		);
	});

	it.skipIf(!hasFfmpeg)("shrinks a large image to fit the model's 2000px limit", async () => {
		const dir = mkdtempSync(join(tmpdir(), "web-access-image-"));
		try {
			const file = join(dir, "wide.png");
			execFileSync("ffmpeg", [
				"-loglevel",
				"error",
				"-f",
				"lavfi",
				"-i",
				"color=c=red:s=3000x1500",
				"-frames:v",
				"1",
				"-y",
				file,
			]);
			await serve("image/png", readFileSync(file), async (url) => {
				const result = await extractContent(url);
				expect(result.error).toBeNull();
				expect(result.content).toMatch(/^Image fetched \(2000×1000, image\/(png|jpeg)\)$/);
				expect(result.thumbnail?.data.length).toBeGreaterThan(0);
			});
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	it("returns SVG markup as text", async () => {
		const svg =
			'<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><title>Logo</title><rect width="10" height="10"/></svg>';
		await serve("image/svg+xml", svg, async (url) => {
			const result = await extractContent(url);
			expect(result.error).toBeNull();
			expect(result.content).toBe(svg);
			expect(result.thumbnail).toBeUndefined();
		});
	});

	it("names the image types it cannot show", async () => {
		await serve("image/avif", Buffer.from("not really avif"), async (url) => {
			const result = await extractContent(url);
			expect(result.error).toContain("Unsupported image type: image/avif");
			expect(result.thumbnail).toBeUndefined();
		});
	});

	it("reports an image that cannot be decoded", async () => {
		await serve("image/png", Buffer.from("definitely not a png"), async (url) => {
			const result = await extractContent(url);
			expect(result.error).toContain("Could not decode image");
		});
	});
});

/**
 * A one-page PDF; `null` leaves the page without a text layer, like a scanned image.
 * `info` is written as the document's Info dictionary, e.g. `/Title (Report)`.
 */
function makePdf(pageText: string | null, info?: string): Buffer {
	const stream = pageText === null ? "q Q" : `BT /F1 24 Tf 72 720 Td (${pageText}) Tj ET`;
	const objects = [
		"<< /Type /Catalog /Pages 2 0 R >>",
		"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
		"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
		`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
		"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
	];
	if (info) objects.push(`<< ${info} >>`);
	let pdf = "%PDF-1.4\n";
	const offsets: number[] = [];
	for (const [index, body] of objects.entries()) {
		offsets.push(pdf.length);
		pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
	}
	const xref = pdf.length;
	pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
	for (const offset of offsets) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
	pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R${info ? " /Info 6 0 R" : ""} >>\nstartxref\n${xref}\n%%EOF\n`;
	return Buffer.from(pdf, "latin1");
}

function savedPdfPath(content: string): string {
	const match = content.match(/^PDF extracted and saved to: (.+\.md)$/m);
	if (!match) throw new Error(`No saved path in: ${content.slice(0, 200)}`);
	return match[1];
}

describe("PDF extraction", () => {
	it("returns the PDF text and keeps one copy per URL in the temp folder", async () => {
		const server = createServer((_request, response) => {
			response.setHeader("content-type", "application/pdf");
			response.end(makePdf("Quarterly report body text"));
		});
		await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
		const saved: string[] = [];
		try {
			const address = server.address();
			if (!address || typeof address === "string") throw new Error("Expected a TCP address");
			const url = `http://127.0.0.1:${address.port}/files/report.pdf`;
			const first = await extractContent(url);
			expect(first.error).toBeNull();
			expect(first.content).toContain("Quarterly report body text");
			saved.push(savedPdfPath(first.content));
			expect(saved[0].startsWith(join(tmpdir(), "pi-web-pdf"))).toBe(true);
			expect(readFileSync(saved[0], "utf8")).toContain("Quarterly report body text");

			const second = await extractContent(url);
			saved.push(savedPdfPath(second.content));
			expect(saved[1]).toBe(saved[0]);
		} finally {
			for (const path of saved) rmSync(path, { force: true });
			await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
		}
	});

	it("reads a PDF whose header comes after a few stray bytes", async () => {
		const server = createServer((_request, response) => {
			response.setHeader("content-type", "application/pdf");
			response.end(Buffer.concat([Buffer.from("\r\n\r\n"), makePdf("Header after stray bytes")]));
		});
		await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
		let saved = "";
		try {
			const address = server.address();
			if (!address || typeof address === "string") throw new Error("Expected a TCP address");
			const result = await extractContent(`http://127.0.0.1:${address.port}/files/stray.pdf`);
			expect(result.error).toBeNull();
			expect(result.content).toContain("Header after stray bytes");
			saved = savedPdfPath(result.content);
		} finally {
			if (saved) rmSync(saved, { force: true });
			await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
		}
	});

	it("reads a local PDF from a path or a file URL", async () => {
		const dir = mkdtempSync(join(tmpdir(), "web-access-pdf-"));
		const saved: string[] = [];
		try {
			const file = join(dir, "local notes.pdf");
			writeFileSync(file, makePdf("Local file body text"));
			for (const input of [file, pathToFileURL(file).href]) {
				const result = await extractContent(input);
				expect(result.error).toBeNull();
				expect(result.title).toBe("local notes");
				expect(result.content).toContain("Local file body text");
				saved.push(savedPdfPath(result.content));
			}
		} finally {
			for (const path of saved) rmSync(path, { force: true });
			rmSync(dir, { recursive: true, force: true });
		}
	});

	it("saves the copy readable only by the current user", async () => {
		const dir = mkdtempSync(join(tmpdir(), "web-access-pdf-"));
		let saved = "";
		try {
			const file = join(dir, "private.pdf");
			writeFileSync(file, makePdf("Private body text"));
			const result = await extractContent(file);
			expect(result.error).toBeNull();
			saved = savedPdfPath(result.content);
			expect(statSync(saved).mode & 0o777).toBe(0o600);
		} finally {
			if (saved) rmSync(saved, { force: true });
			rmSync(dir, { recursive: true, force: true });
		}
	});

	it("does not write through a pi-web-pdf link someone else planted in the temp folder", async () => {
		const temp = mkdtempSync(join(tmpdir(), "web-access-tmpdir-"));
		const previous = process.env.TMPDIR;
		try {
			const target = join(temp, "elsewhere");
			mkdirSync(target);
			symlinkSync(target, join(temp, "pi-web-pdf"));
			const file = join(temp, "secret.pdf");
			writeFileSync(file, makePdf("Secret body text"));
			process.env.TMPDIR = temp;
			const result = await extractContent(file);
			expect(result.error).toBeNull();
			expect(readdirSync(target)).toEqual([]);
			const saved = savedPdfPath(result.content);
			expect(saved.startsWith(`${join(temp, "pi-web-pdf")}/`)).toBe(false);
			expect(statSync(saved).mode & 0o777).toBe(0o600);
		} finally {
			if (previous === undefined) delete process.env.TMPDIR;
			else process.env.TMPDIR = previous;
			rmSync(temp, { recursive: true, force: true });
		}
	});

	it("tightens a copy folder and copy left readable by an earlier version", async () => {
		const temp = mkdtempSync(join(tmpdir(), "web-access-tmpdir-"));
		const previous = process.env.TMPDIR;
		try {
			const file = join(temp, "old.pdf");
			writeFileSync(file, makePdf("Old body text"));
			process.env.TMPDIR = temp;
			const first = await extractContent(file);
			expect(first.error).toBeNull();
			const saved = savedPdfPath(first.content);
			expect(saved.startsWith(`${join(temp, "pi-web-pdf")}/`)).toBe(true);
			chmodSync(join(temp, "pi-web-pdf"), 0o755);
			chmodSync(saved, 0o644);
			const second = await extractContent(file);
			expect(savedPdfPath(second.content)).toBe(saved);
			expect(statSync(join(temp, "pi-web-pdf")).mode & 0o777).toBe(0o700);
			expect(statSync(saved).mode & 0o777).toBe(0o600);
		} finally {
			if (previous === undefined) delete process.env.TMPDIR;
			else process.env.TMPDIR = previous;
			rmSync(temp, { recursive: true, force: true });
		}
	});

	it("makes one private copy folder for overlapping extractions when pi-web-pdf is a link", async () => {
		const temp = mkdtempSync(join(tmpdir(), "web-access-tmpdir-"));
		const previous = process.env.TMPDIR;
		try {
			const target = join(temp, "elsewhere");
			mkdirSync(target);
			symlinkSync(target, join(temp, "pi-web-pdf"));
			const files = ["one", "two", "three"].map((name) => {
				const file = join(temp, `${name}.pdf`);
				writeFileSync(file, makePdf(`Body of ${name}`));
				return file;
			});
			process.env.TMPDIR = temp;
			const results = await Promise.all(files.map((file) => extractContent(file)));
			const dirs = results.map((result) => {
				expect(result.error).toBeNull();
				return dirname(savedPdfPath(result.content));
			});
			expect(new Set(dirs).size).toBe(1);
			expect(dirs[0]).not.toBe(join(temp, "pi-web-pdf"));
			expect(readdirSync(target)).toEqual([]);
		} finally {
			if (previous === undefined) delete process.env.TMPDIR;
			else process.env.TMPDIR = previous;
			rmSync(temp, { recursive: true, force: true });
		}
	});

	it("does not save into a shared pi-web-pdf folder owned by someone else", async () => {
		const temp = mkdtempSync(join(tmpdir(), "web-access-tmpdir-"));
		const previous = process.env.TMPDIR;
		const uid = process.getuid?.() ?? 0;
		const getuid = vi.spyOn(process, "getuid").mockReturnValue(uid + 1);
		try {
			const file = join(temp, "shared.pdf");
			writeFileSync(file, makePdf("Shared body text"));
			process.env.TMPDIR = temp;
			const result = await extractContent(file);
			expect(result.error).toBeNull();
			expect(savedPdfPath(result.content).startsWith(`${join(temp, "pi-web-pdf")}/`)).toBe(false);
		} finally {
			getuid.mockRestore();
			if (previous === undefined) delete process.env.TMPDIR;
			else process.env.TMPDIR = previous;
			rmSync(temp, { recursive: true, force: true });
		}
	});

	it("titles a PDF reached through a file link after the link and keeps one copy", async () => {
		const dir = mkdtempSync(join(tmpdir(), "web-access-pdf-"));
		const saved: string[] = [];
		try {
			const real = join(dir, "a1b2c3.pdf");
			writeFileSync(real, makePdf("Linked file body"));
			const link = join(dir, "nice-name.pdf");
			symlinkSync(real, link);
			const viaLink = await extractContent(link);
			expect(viaLink.error).toBeNull();
			expect(viaLink.title).toBe("nice-name");
			saved.push(savedPdfPath(viaLink.content));
			const direct = await extractContent(real);
			expect(direct.error).toBeNull();
			saved.push(savedPdfPath(direct.content));
			expect(saved[1]).toBe(saved[0]);
		} finally {
			for (const path of saved) rmSync(path, { force: true });
			rmSync(dir, { recursive: true, force: true });
		}
	});

	it("keeps one copy of a local PDF reached through a linked folder", async () => {
		const dir = mkdtempSync(join(tmpdir(), "web-access-pdf-"));
		const saved: string[] = [];
		try {
			const real = join(dir, "real");
			mkdirSync(real);
			writeFileSync(join(real, "linked.pdf"), makePdf("Linked body text"));
			symlinkSync(real, join(dir, "link"));
			for (const input of [join(real, "linked.pdf"), join(dir, "link", "linked.pdf")]) {
				const result = await extractContent(input);
				expect(result.error).toBeNull();
				saved.push(savedPdfPath(result.content));
			}
			expect(saved[1]).toBe(saved[0]);
		} finally {
			for (const path of saved) rmSync(path, { force: true });
			rmSync(dir, { recursive: true, force: true });
		}
	});

	it("ignores a title stored as undecoded hex and names the PDF after its file", async () => {
		const dir = mkdtempSync(join(tmpdir(), "web-access-pdf-"));
		let saved = "";
		try {
			const file = join(dir, "minutes.pdf");
			writeFileSync(file, makePdf("Meeting minutes body", "/Title (<BCBFB9D9BDBAC7EF>)"));
			const result = await extractContent(file);
			expect(result.error).toBeNull();
			expect(result.title).toBe("minutes");
			saved = savedPdfPath(result.content);
		} finally {
			if (saved) rmSync(saved, { force: true });
			rmSync(dir, { recursive: true, force: true });
		}
	});

	it("says when a local PDF does not exist", async () => {
		const missing = join(tmpdir(), "web-access-missing-dir", "absent.pdf");
		const result = await extractContent(missing);
		expect(result.error).toContain("File not found");
	});

	it("reports a PDF without a text layer as an error instead of an empty page", async () => {
		const dir = mkdtempSync(join(tmpdir(), "web-access-pdf-"));
		try {
			const file = join(dir, "scan.pdf");
			writeFileSync(file, makePdf(null));
			const result = await extractContent(file);
			expect(result.error).toContain("no extractable text");
			expect(result.content).toBe("");
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});

const hasFfmpeg = !(spawnSync("ffmpeg", ["-version"]).error || spawnSync("ffprobe", ["-version"]).error);

/**
 * Puts a fake `yt-dlp` first on PATH. `-J` prints `info`; a download writes a copy of
 * `clip` for each requested section, the way yt-dlp names sections with %(section_start)s.
 * `--load-info-json` writes `captions.json3` from `dir` as the requested caption track, or,
 * like yt-dlp with -i, prints `captions-error.txt` to stderr and exits 0 without writing it.
 * Every invocation's arguments are appended to the returned log file, one call per line.
 */
function installFakeYtDlp(dir: string, info: object, clip: string): { log: string; restore: () => void } {
	const log = join(dir, "calls.log");
	const script = `#!/bin/sh
echo "$*" >> "${log}"
if [ "$1" = "-J" ]; then cat "${join(dir, "info.json")}"; exit 0; fi
if [ "$1" = "--load-info-json" ]; then
  cp "$2" "${join(dir, "loaded-info.json")}"
  if [ -f "${join(dir, "captions-error.txt")}" ]; then cat "${join(dir, "captions-error.txt")}" >&2; exit 0; fi
  out=""; lang=""
  while [ $# -gt 0 ]; do
    case "$1" in
      -o) out="$2"; shift 2;;
      --sub-langs) lang="$2"; shift 2;;
      *) shift;;
    esac
  done
  cp "${join(dir, "captions.json3")}" "$(echo "$out" | sed "s/%(ext)s/$lang.json3/")"
  exit 0
fi
out=""; sections=""
while [ $# -gt 0 ]; do
  case "$1" in
    --download-sections) sections="$sections $2"; shift 2;;
    -o) out="$2"; shift 2;;
    *) shift;;
  esac
done
for s in $sections; do
  start=$(echo "$s" | sed 's/^\\*//; s/-.*//')
  cp "${clip}" "$(echo "$out" | sed "s/%(section_start)s/$start/; s/%(ext)s/mp4/")"
done
`;
	writeFileSync(join(dir, "info.json"), JSON.stringify(info));
	writeFileSync(join(dir, "yt-dlp"), script, { mode: 0o755 });
	const previousPath = process.env.PATH;
	process.env.PATH = `${dir}:${previousPath}`;
	return {
		log,
		restore: () => {
			process.env.PATH = previousPath;
		},
	};
}

describe("YouTube frames", () => {
	it.skipIf(!hasFfmpeg)("downloads one-second sections with yt-dlp and returns their first frames", async () => {
		const dir = mkdtempSync(join(tmpdir(), "web-access-yt-frames-"));
		const clip = join(dir, "clip.mp4");
		execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "color=c=red:s=16x16:d=1", "-y", clip]);
		const fake = installFakeYtDlp(dir, { title: "Fake video", duration: 120 }, clip);
		try {
			const result = await extractContent("https://www.youtube.com/watch?v=dQw4w9WgXcQ", undefined, {
				timestamp: "0:30-0:40",
				frames: 3,
			});
			expect(result.error).toBeNull();
			expect(result.frames?.map((frame) => frame.timestamp)).toEqual(["0:30", "0:35", "0:40"]);
			expect(result.frames?.every((frame) => frame.mimeType === "image/jpeg" && /^\/9j\//.test(frame.data))).toBe(true);
			const download = readFileSync(fake.log, "utf8")
				.split("\n")
				.find((line) => line.includes("--download-sections"));
			expect(download).toContain("--download-sections *30-31 --download-sections *35-36 --download-sections *40-41");
		} finally {
			fake.restore();
			rmSync(dir, { recursive: true, force: true });
		}
	});

	it.skipIf(!hasFfmpeg)("moves a frame requested at the very end inside the video", async () => {
		const dir = mkdtempSync(join(tmpdir(), "web-access-yt-frames-"));
		const clip = join(dir, "clip.mp4");
		execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "color=c=blue:s=16x16:d=1", "-y", clip]);
		const fake = installFakeYtDlp(dir, { title: "Fake video", duration: 61.4 }, clip);
		try {
			const result = await extractContent("https://youtu.be/dQw4w9WgXcQ", undefined, { frames: 2 });
			expect(result.error).toBeNull();
			expect(result.frames?.map((frame) => frame.timestamp)).toEqual(["0:00", "1:00"]);
		} finally {
			fake.restore();
			rmSync(dir, { recursive: true, force: true });
		}
	});
});

describe("YouTube transcripts", () => {
	const talk = {
		title: "Talk title",
		channel: "Talk channel",
		duration: 75,
		language: "ko",
		webpage_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
		subtitles: { live_chat: [{ ext: "json", url: "https://captions.test/chat" }] },
		automatic_captions: {
			"en-orig": [{ ext: "json3", url: "https://captions.test/en-orig" }],
			"ko-orig": [{ ext: "json3", url: "https://captions.test/ko-orig" }],
		},
	};
	const captions = {
		events: [
			{ tStartMs: 0, segs: [{ utf8: "hello" }, { utf8: " everyone" }] },
			{ tStartMs: 45_000, segs: [{ utf8: "second part" }] },
		],
	};
	let dir: string;
	let fake: { log: string; restore: () => void };

	beforeEach(() => {
		// Each test starts without a pause, a request log or cached transcripts.
		rmSync(join(configDir, "web-access"), { recursive: true, force: true });
		rmSync(join(configDir, "youtube-transcripts"), { recursive: true, force: true });
		setCaptionLimitsForTests({ minIntervalMs: 0 });
		dir = mkdtempSync(join(tmpdir(), "web-access-yt-captions-"));
		writeFileSync(join(dir, "captions.json3"), JSON.stringify(captions));
		fake = installFakeYtDlp(dir, talk, "");
	});

	afterEach(() => {
		fake.restore();
		setCaptionLimitsForTests(null);
		rmSync(dir, { recursive: true, force: true });
	});

	const calls = (flag: string) =>
		readFileSync(fake.log, "utf8")
			.split("\n")
			.filter((line) => line.startsWith(flag));

	it("downloads the spoken language's captions with yt-dlp and adds a header", async () => {
		const result = await extractContent("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
		expect(result.error).toBeNull();
		expect(result.title).toBe("Talk title");
		expect(result.duration).toBe(75);
		expect(result.content).toBe(
			"# Talk title\n\n> Channel: Talk channel · Duration: 1:15 · Captions: ko-orig (speech recognition)\n" +
				"> Source: https://www.youtube.com/watch?v=dQw4w9WgXcQ\n\n[0:00] hello everyone\n[0:45] second part",
		);
		const [download] = calls("--load-info-json");
		expect(download).toContain("--write-auto-subs --sub-langs ko-orig --sub-format json3");
		// Without webpage_url, a failed download cannot make yt-dlp extract the video again.
		const loaded = JSON.parse(readFileSync(join(dir, "loaded-info.json"), "utf8"));
		expect(loaded.webpage_url).toBeUndefined();
		expect(loaded.title).toBe("Talk title");
	});

	it("serves a transcript read in the last week without asking YouTube again", async () => {
		const first = await extractContent("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
		const callsAfterFirst = readFileSync(fake.log, "utf8");
		const second = await extractContent("https://youtu.be/dQw4w9WgXcQ");
		expect(second.error).toBeNull();
		expect(second.content).toBe(first.content);
		expect(second.duration).toBe(75);
		expect(readFileSync(fake.log, "utf8")).toBe(callsAfterFirst);
	});

	it("pauses every caption request for an hour after YouTube answers 429", async () => {
		writeFileSync(
			join(dir, "captions-error.txt"),
			"WARNING: Unable to download video subtitles for 'ko-orig': HTTP Error 429: Too Many Requests\n",
		);
		const blocked = await extractContent("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
		expect(blocked.error).toContain("YouTube is blocking caption requests from this network (HTTP 429)");
		expect(blocked.error).toContain("(1 hour more)");
		const callsAfterBlock = readFileSync(fake.log, "utf8");

		const next = await extractContent("https://www.youtube.com/watch?v=aaaaaaaaaaa");
		expect(next.error).toContain("Caption requests are paused until");
		expect(readFileSync(fake.log, "utf8")).toBe(callsAfterBlock);
	});

	it("doubles the pause while YouTube keeps answering 429, and clears it after a success", async () => {
		const state = join(configDir, "web-access", "youtube-captions.json");
		mkdirSync(dirname(state), { recursive: true });
		writeFileSync(
			state,
			JSON.stringify({ version: 1, strikes: 1, requests: [], pausedUntil: new Date(0).toISOString() }),
		);
		writeFileSync(
			join(dir, "captions-error.txt"),
			"WARNING: Unable to download video subtitles: HTTP Error 429: Too Many Requests\n",
		);
		const blocked = await extractContent("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
		expect(blocked.error).toContain("(2 hours more)");

		writeFileSync(state, JSON.stringify({ version: 1, strikes: 3, requests: [] }));
		rmSync(join(dir, "captions-error.txt"));
		expect((await extractContent("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).error).toBeNull();
		expect(JSON.parse(readFileSync(state, "utf8")).strikes).toBe(0);
	});

	it("spaces caption requests apart", async () => {
		setCaptionLimitsForTests({ minIntervalMs: 400 });
		await extractContent("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
		const started = Date.now();
		const second = await extractContent("https://www.youtube.com/watch?v=aaaaaaaaaaa");
		expect(second.error).toBeNull();
		expect(Date.now() - started).toBeGreaterThanOrEqual(350);
	});

	it("stops at the hourly limit without asking YouTube", async () => {
		setCaptionLimitsForTests({ minIntervalMs: 0, hourlyLimit: 1 });
		expect((await extractContent("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).error).toBeNull();
		const limited = await extractContent("https://www.youtube.com/watch?v=aaaaaaaaaaa");
		expect(limited.error).toContain("Caption request limit reached: 1 in the last hour");
		expect(calls("--load-info-json")).toHaveLength(1);
	});

	it("points to frames when a video has no captions", async () => {
		writeFileSync(join(dir, "info.json"), JSON.stringify({ title: "Rain sounds", duration: 3600 }));
		const result = await extractContent("https://youtu.be/dQw4w9WgXcQ");
		expect(result.error).toContain("no captions");
		expect(result.error).toContain("timestamp or frames");
		expect(result.title).toBe("Rain sounds");
		expect(calls("--load-info-json")).toHaveLength(0);
	});

	it("reports why yt-dlp could not read the video", async () => {
		const dir = mkdtempSync(join(tmpdir(), "web-access-yt-captions-"));
		const previousPath = process.env.PATH;
		writeFileSync(
			join(dir, "yt-dlp"),
			"#!/bin/sh\necho 'ERROR: [youtube] x: Sign in to confirm your age.' >&2\nexit 1\n",
			{ mode: 0o755 },
		);
		process.env.PATH = `${dir}:${previousPath}`;
		try {
			const result = await extractContent("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
			expect(result.error).toBe("Video is age-restricted and requires authentication");
		} finally {
			process.env.PATH = previousPath;
			rmSync(dir, { recursive: true, force: true });
		}
	});

	it.each([
		["ERROR: [youtube] x: Content delivery failed", "yt-dlp failed: ERROR: [youtube] x: Content delivery failed"],
		[
			"ERROR: [youtube] x: This live event will begin in 3 hours",
			"This is a live stream or premiere; yt-dlp cannot read it until it has ended",
		],
		[
			"ERROR: [youtube] x: Video unavailable. This video is unavailable",
			"Video is unavailable in your region or has been removed",
		],
		[
			"ERROR: [youtube] x: HTTP Error 503: Service Unavailable",
			"yt-dlp failed: ERROR: [youtube] x: HTTP Error 503: Service Unavailable",
		],
		[
			"ERROR: [youtube] x: Requested format is not available",
			"yt-dlp failed: ERROR: [youtube] x: Requested format is not available",
		],
		[
			"ERROR: [youtube] x: Sign in to confirm you're not a bot",
			"YouTube asked to confirm this is not a bot (the network is rate-limited or blocked); try again later",
		],
		[
			"ERROR: [youtube] x: Premiere will begin shortly",
			"This is a live stream or premiere; yt-dlp cannot read it until it has ended",
		],
	])("maps the yt-dlp error %j", async (stderr, expected) => {
		const dir = mkdtempSync(join(tmpdir(), "web-access-yt-captions-"));
		const previousPath = process.env.PATH;
		const quoted = stderr.replaceAll("'", "'\\''");
		writeFileSync(join(dir, "yt-dlp"), `#!/bin/sh\necho '${quoted}' >&2\nexit 1\n`, { mode: 0o755 });
		process.env.PATH = `${dir}:${previousPath}`;
		try {
			const result = await extractContent("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
			expect(result.error).toBe(expected);
		} finally {
			process.env.PATH = previousPath;
			rmSync(dir, { recursive: true, force: true });
		}
	});
});

describe("video content without Gemini", () => {
	it("explains how to extract images from a local video", async () => {
		const dir = mkdtempSync(join(tmpdir(), "web-access-video-"));
		try {
			const file = join(dir, "clip.mp4");
			writeFileSync(file, "placeholder");
			const result = await extractContent(file);
			expect(result.error).toContain("Use timestamp or frames");
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	it.skipIf(Boolean(spawnSync("ffmpeg", ["-version"]).error || spawnSync("ffprobe", ["-version"]).error))(
		"extracts a real JPEG frame from a local video without an API key",
		async () => {
			const dir = mkdtempSync(join(tmpdir(), "web-access-frames-"));
			try {
				const file = join(dir, "clip.mp4");
				execFileSync("ffmpeg", [
					"-loglevel",
					"error",
					"-f",
					"lavfi",
					"-i",
					"color=c=black:s=16x16:d=1",
					"-c:v",
					"mpeg4",
					"-y",
					file,
				]);
				const result = await extractContent(file, undefined, { frames: 1 });
				expect(result.error).toBeNull();
				expect(result.frames?.[0]?.mimeType).toBe("image/jpeg");
				expect(result.frames?.[0]?.data).toMatch(/^\/9j\//);
			} finally {
				rmSync(dir, { recursive: true, force: true });
			}
		},
	);
});
