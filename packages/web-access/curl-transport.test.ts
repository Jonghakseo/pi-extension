import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingHttpHeaders, type RequestListener } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setConfigPathForTests } from "./config.js";
import { createCurlFetch, curlSetupProblem } from "./curl-transport.js";
import { extractContent } from "./extract.js";

const ARTICLE = `<html><body><article><h1>Real page</h1>${"<p>Paragraph that only the browser-like fetch receives.</p>".repeat(20)}</article></body></html>`;

let dir: string;
let configPath: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "web-access-curl-"));
	configPath = join(dir, "web-search.json");
});

afterEach(() => {
	setConfigPathForTests(null);
	rmSync(dir, { recursive: true, force: true });
});

function useConfig(fetchContent: Record<string, unknown> | undefined): void {
	writeFileSync(configPath, JSON.stringify({ ssrf: { allowRanges: ["127.0.0.0/8"] }, fetchContent }));
	setConfigPathForTests(configPath);
}

/** A stand-in for curl-impersonate: logs its arguments and writes the response files it was given. */
function fakeCurl(head: string, body: string | Buffer = "", exitCode = 0): { command: string; log: string } {
	const command = join(dir, "fake-curl");
	const log = join(dir, "calls.log");
	writeFileSync(join(dir, "head.txt"), head);
	writeFileSync(join(dir, "body.txt"), body);
	writeFileSync(
		command,
		`#!/bin/sh
printf '%s\\n' "$*" >> "${log}"
if [ ${exitCode} -ne 0 ]; then echo "curl: (7) Failed to connect" >&2; exit ${exitCode}; fi
while [ $# -gt 0 ]; do
  case "$1" in
    --dump-header) cp "${join(dir, "head.txt")}" "$2"; shift 2;;
    --output) cp "${join(dir, "body.txt")}" "$2"; shift 2;;
    *) shift;;
  esac
done
`,
		{ mode: 0o755 },
	);
	return { command, log };
}

/** A curl stand-in that never answers in time. */
function sleepingCurl(seconds: number): string {
	const command = join(dir, "sleeping-curl");
	writeFileSync(command, `#!/bin/sh\nsleep ${seconds}\n`, { mode: 0o755 });
	return command;
}

async function withServer(handler: RequestListener, run: (base: string) => Promise<void>): Promise<void> {
	const server = createServer(handler);
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	try {
		const address = server.address();
		if (!address || typeof address === "string") throw new Error("Expected a TCP address");
		await run(`http://127.0.0.1:${address.port}`);
	} finally {
		server.closeAllConnections();
		await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
	}
}

/** A one-page PDF whose page has no text layer, like a scanned image. */
function scannedPdf(): Buffer {
	return onePagePdf(null);
}

/** A one-page PDF with `pageText` on its page. */
function textPdf(pageText: string): Buffer {
	return onePagePdf(pageText);
}

function onePagePdf(pageText: string | null): Buffer {
	const stream = pageText === null ? "q Q" : `BT /F1 24 Tf 72 720 Td (${pageText}) Tj ET`;
	const objects = [
		"<< /Type /Catalog /Pages 2 0 R >>",
		"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
		"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
		`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
		"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
	];
	let pdf = "%PDF-1.4\n";
	const offsets: number[] = [];
	for (const [index, body] of objects.entries()) {
		offsets.push(pdf.length);
		pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
	}
	const xref = pdf.length;
	pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
	for (const offset of offsets) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
	pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
	return Buffer.from(pdf, "latin1");
}

const forbidden: RequestListener = (_request, response) => {
	response.statusCode = 403;
	response.end("blocked");
};

describe("fetchContent.curl second attempt", () => {
	it("reads a page through the configured command after Node's fetch was refused", async () => {
		const curl = fakeCurl(
			"HTTP/2 200\r\ncontent-type: text/html; charset=utf-8\r\ncontent-encoding: br\r\n\r\n",
			ARTICLE,
		);
		useConfig({ curl: [curl.command, "--impersonate", "chrome146"] });
		await withServer(forbidden, async (base) => {
			const result = await extractContent(`${base}/page`);
			expect(result.error).toBeNull();
			expect(result.content).toContain("Paragraph that only the browser-like fetch receives.");
			const calls = readFileSync(curl.log, "utf8").trim().split("\n");
			expect(calls).toHaveLength(1);
			expect(calls[0].startsWith("--impersonate chrome146 --silent")).toBe(true);
			expect(calls[0]).toContain("--no-location");
			expect(calls[0].toLowerCase()).not.toContain("user-agent");
			expect(calls[0].endsWith(`${base}/page`)).toBe(true);
		});
	});

	it("does not run the command when Node's fetch reads the page", async () => {
		const curl = fakeCurl("HTTP/1.1 500 Internal Server Error\r\n\r\n");
		useConfig({ curl: curl.command });
		await withServer(
			(_request, response) => {
				response.setHeader("content-type", "text/html");
				response.end(ARTICLE);
			},
			async (base) => {
				const result = await extractContent(`${base}/page`);
				expect(result.error).toBeNull();
				expect(existsSync(curl.log)).toBe(false);
			},
		);
	});

	it("does not run any command when the setting is absent", async () => {
		const curl = fakeCurl("HTTP/1.1 200 OK\r\ncontent-type: text/html\r\n\r\n", ARTICLE);
		useConfig(undefined);
		await withServer(forbidden, async (base) => {
			const result = await extractContent(`${base}/page`);
			expect(result.error).toBe("HTTP 403: Forbidden");
			expect(existsSync(curl.log)).toBe(false);
		});
	});

	it("keeps Node's error and adds curl's when both attempts fail", async () => {
		const curl = fakeCurl("", "", 7);
		useConfig({ curl: curl.command });
		await withServer(forbidden, async (base) => {
			const result = await extractContent(`${base}/page`);
			expect(result.error).toBe("HTTP 403: Forbidden (curl: curl failed (exit 7): curl: (7) Failed to connect)");
		});
	});

	it("checks a redirect that curl returns before following it", async () => {
		const curl = fakeCurl("HTTP/1.1 302 Found\r\nlocation: http://169.254.169.254/latest/meta-data\r\n\r\n");
		useConfig({ curl: curl.command });
		await withServer(forbidden, async (base) => {
			const result = await extractContent(`${base}/page`);
			expect(result.error).toContain("(curl: Blocked");
			expect(readFileSync(curl.log, "utf8").trim().split("\n")).toHaveLength(1);
		});
	});

	it("names a command that cannot be found", async () => {
		useConfig({ curl: join(dir, "missing-curl") });
		await withServer(forbidden, async (base) => {
			const result = await extractContent(`${base}/page`);
			expect(result.error).toContain(`fetchContent.curl command not found: ${join(dir, "missing-curl")}`);
		});
	});

	it("does not download a PDF again through curl when its text cannot be extracted", async () => {
		const curl = fakeCurl("HTTP/1.1 200 OK\r\ncontent-type: application/pdf\r\n\r\n");
		useConfig({ curl: curl.command });
		await withServer(
			(_request, response) => {
				response.setHeader("content-type", "application/pdf");
				response.end(scannedPdf());
			},
			async (base) => {
				const result = await extractContent(`${base}/scan.pdf`);
				expect(result.error).toContain("no extractable text");
				expect(existsSync(curl.log)).toBe(false);
			},
		);
	});

	it("retries through curl when a .pdf URL answers with a page instead of a PDF", async () => {
		const curl = fakeCurl("HTTP/1.1 200 OK\r\ncontent-type: application/pdf\r\n\r\n", textPdf("Paper body text"));
		useConfig({ curl: curl.command });
		let saved = "";
		try {
			await withServer(
				(_request, response) => {
					response.setHeader("content-type", "text/html");
					response.end("<html><body>Checking your browser...</body></html>");
				},
				async (base) => {
					const result = await extractContent(`${base}/doc.pdf`);
					expect(result.error).toBeNull();
					expect(result.content).toContain("Paper body text");
					saved = result.content.match(/^PDF extracted and saved to: (.+\.md)$/m)?.[1] ?? "";
					expect(existsSync(curl.log)).toBe(true);
				},
			);
		} finally {
			if (saved) rmSync(saved, { force: true });
		}
	});

	it("keeps the PDF size limit final when the body is larger than the limit without a length", async () => {
		const curl = fakeCurl("HTTP/1.1 200 OK\r\ncontent-type: application/pdf\r\n\r\n");
		useConfig({ curl: curl.command });
		await withServer(
			(_request, response) => {
				response.on("error", () => {});
				response.setHeader("content-type", "application/pdf");
				const chunk = Buffer.alloc(1024 * 1024, 0x20);
				response.write("%PDF-1.4\n");
				let sent = 0;
				const send = () => {
					while (sent < 21 && !response.destroyed) {
						sent++;
						if (!response.write(chunk)) {
							response.once("drain", send);
							return;
						}
					}
					response.end();
				};
				send();
			},
			async (base) => {
				const result = await extractContent(`${base}/big.pdf`);
				expect(result.error).toBe("Response too large (20MB)");
				expect(existsSync(curl.log)).toBe(false);
			},
		);
	});

	it("keeps one URL within one and a half times the direct timeout, and says it timed out", async () => {
		useConfig({ curl: sleepingCurl(5) });
		await withServer(
			() => {},
			async (base) => {
				const started = Date.now();
				const result = await extractContent(`${base}/slow`, undefined, { timeoutMs: 400 });
				const elapsed = Date.now() - started;
				expect(elapsed).toBeGreaterThanOrEqual(400);
				expect(elapsed).toBeLessThan(1500);
				// The curl stage had its own, shorter limit; the process may be killed before it logs anything.
				expect(result.error).toMatch(/^Timed out after 0\.4s \(curl: Timed out after 0\.1s\)$/);
			},
		);
	});

	it("reports an invalid setting even when Node's fetch would have read the page", async () => {
		useConfig({ curl: ["curl", ""] });
		await withServer(
			(_request, response) => {
				response.setHeader("content-type", "text/html");
				response.end(ARTICLE);
			},
			async (base) => {
				const result = await extractContent(`${base}/page`);
				expect(result.error).toContain("fetchContent.curl must be a command");
			},
		);
	});

	it("rejects a setting that is not a command", async () => {
		useConfig({ curl: 42 });
		await withServer(forbidden, async (base) => {
			const result = await extractContent(`${base}/page`);
			expect(result.error).toContain("fetchContent.curl must be a command");
		});
	});
});

describe.skipIf(Boolean(spawnSync("curl", ["--version"]).error))("createCurlFetch with the system curl", () => {
	it("returns the status, headers and body, and hands a redirect back instead of following it", async () => {
		const seen: IncomingHttpHeaders[] = [];
		await withServer(
			(request, response) => {
				seen.push(request.headers);
				if (request.url === "/moved") {
					response.statusCode = 301;
					response.setHeader("location", "/elsewhere");
					response.end();
					return;
				}
				response.setHeader("content-type", "text/plain; charset=utf-8");
				response.setHeader("x-test", "yes");
				response.end("hello from curl");
			},
			async (base) => {
				const curlFetch = createCurlFetch(["curl"], 5000, 1024 * 1024);
				const ok = await curlFetch(`${base}/text`, {
					headers: { Accept: "text/plain", "User-Agent": "extension-agent" },
				});
				expect(ok.status).toBe(200);
				expect(ok.headers.get("x-test")).toBe("yes");
				expect(await ok.text()).toBe("hello from curl");
				expect(seen[0].accept).toBe("text/plain");
				expect(seen[0]["user-agent"]).not.toBe("extension-agent");

				const moved = await curlFetch(`${base}/moved`);
				expect(moved.status).toBe(301);
				expect(moved.headers.get("location")).toBe("/elsewhere");
				expect(seen).toHaveLength(2);
			},
		);
	});

	it("sends brackets and braces in the URL as they are instead of expanding them", async () => {
		const paths: string[] = [];
		await withServer(
			(request, response) => {
				paths.push(String(request.url));
				response.end("ok");
			},
			async (base) => {
				const curlFetch = createCurlFetch(["curl"], 5000, 1024 * 1024);
				const response = await curlFetch(`${base}/list?filter[status]=open&ids={1,2}`);
				expect(response.status).toBe(200);
				expect(paths).toEqual(["/list?filter[status]=open&ids={1,2}"]);
			},
		);
	});
});

describe("curlSetupProblem", () => {
	it("is null without the setting or when the command can be run", () => {
		useConfig(undefined);
		expect(curlSetupProblem()).toBeNull();
		const curl = fakeCurl("HTTP/1.1 200 OK\r\n\r\n");
		useConfig({ curl: [curl.command, "--impersonate", "chrome146"] });
		expect(curlSetupProblem()).toBeNull();
	});

	it("finds a bare command name on PATH", () => {
		fakeCurl("HTTP/1.1 200 OK\r\n\r\n");
		const previous = process.env.PATH;
		process.env.PATH = `${dir}:${previous}`;
		try {
			useConfig({ curl: "fake-curl" });
			expect(curlSetupProblem()).toBeNull();
			useConfig({ curl: "no-such-curl-command" });
			expect(curlSetupProblem()).toBe(
				"fetchContent.curl command not found: no-such-curl-command. Page fetches use Node's fetch only until it is installed or the setting is fixed.",
			);
		} finally {
			process.env.PATH = previous;
		}
	});

	it("names a setting that is not a command", () => {
		useConfig({ curl: 42 });
		expect(curlSetupProblem()).toContain("fetchContent.curl must be a command");
	});
});
