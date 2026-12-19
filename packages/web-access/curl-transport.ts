/**
 * Optional second attempt for page fetches through a curl command (`fetchContent.curl`).
 *
 * Many bot checks reject Node's fetch by how it opens the TLS connection.
 * curl-impersonate (e.g. `curl_chrome146`) connects the way Chrome does, so a page
 * that answered Node with 403 often sends the real page. Node's fetch stays the first
 * attempt; curl only runs when that attempt failed.
 */
import { execFile } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { CONFIG_PATH, loadConfigSection } from "./config.js";

/** The configured command and its arguments, or null when `fetchContent.curl` is not set. */
export function loadCurlCommand(): string[] | null {
	return loadConfigSection<string[] | null>("fetch-content-curl", null, (raw) => {
		const value = raw.fetchContent?.curl;
		if (value === undefined || value === null) return null;
		const invalid = () =>
			new Error(
				`fetchContent.curl must be a command such as "curl_chrome146" or an array of the command and its arguments in ${CONFIG_PATH}`,
			);
		if (typeof value === "string") {
			if (!value.trim()) throw invalid();
			return [value.trim()];
		}
		if (!Array.isArray(value) || value.length === 0) throw invalid();
		if (!value.every((part) => typeof part === "string" && part.length > 0)) throw invalid();
		return value as string[];
	});
}

function isExecutableFile(path: string): boolean {
	try {
		accessSync(path, constants.X_OK);
		return statSync(path).isFile();
	} catch {
		return false;
	}
}

/**
 * Why `fetchContent.curl` cannot work, for a warning when a session starts, or null when it is
 * unset or runnable. A bare name is looked up on PATH, as execFile does.
 */
export function curlSetupProblem(): string | null {
	let command: string[] | null;
	try {
		command = loadCurlCommand();
	} catch (err) {
		return err instanceof Error ? err.message : String(err);
	}
	if (!command) return null;
	const name = command[0];
	const candidates = name.includes("/")
		? [name]
		: (process.env.PATH ?? "")
				.split(delimiter)
				.filter(Boolean)
				.map((dir) => join(dir, name));
	if (candidates.some(isExecutableFile)) return null;
	return `fetchContent.curl command not found: ${name}. Page fetches use Node's fetch only until it is installed or the setting is fixed.`;
}

function lastResponseHead(raw: string): { status: number; headers: Headers } {
	// With a proxy or 100-continue curl writes several header blocks; the last one is the response.
	const blocks = raw.split(/\r?\n\r?\n/).filter((block) => block.trimStart().startsWith("HTTP/"));
	const lines = (blocks[blocks.length - 1] ?? "").trim().split(/\r?\n/);
	const status = Number(lines[0]?.split(" ")[1]);
	const headers = new Headers();
	for (const line of lines.slice(1)) {
		const colon = line.indexOf(":");
		if (colon <= 0) continue;
		const name = line.slice(0, colon).trim().toLowerCase();
		// The body file is already decoded and complete, so these no longer describe it.
		if (name === "content-encoding" || name === "content-length" || name === "transfer-encoding") continue;
		try {
			headers.append(name, line.slice(colon + 1).trim());
		} catch {}
	}
	return { status, headers };
}

/**
 * A `fetch` for one GET request through the curl command. curl never follows redirects
 * (`--no-location` comes after the configured arguments), so `fetchRemoteUrl` still checks
 * every hop. `--globoff` sends `[]` and `{}` in the URL as they are instead of expanding them.
 * The extension's User-Agent is left out so the command's browser User-Agent is used, and
 * `--proxy ""` keeps curl off proxy environment variables, as Node's fetch is.
 */
export function createCurlFetch(command: string[], timeoutMs: number, maxBytes: number): typeof fetch {
	return async (input, init) => {
		const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
		const dir = await mkdtemp(join(tmpdir(), "pi-curl-"));
		const headerFile = join(dir, "headers");
		const bodyFile = join(dir, "body");
		const args = [
			...command.slice(1),
			"--silent",
			"--show-error",
			"--compressed",
			"--no-location",
			"--globoff",
			"--proxy",
			"",
			"--max-time",
			String(Math.max(1, Math.ceil(timeoutMs / 1000))),
			"--max-filesize",
			String(maxBytes),
			"--dump-header",
			headerFile,
			"--output",
			bodyFile,
		];
		for (const [name, value] of new Headers(init?.headers)) {
			if (name !== "user-agent") args.push("--header", `${name}: ${value}`);
		}
		args.push(url);
		try {
			await new Promise<void>((resolve, reject) => {
				execFile(
					command[0],
					args,
					{ signal: init?.signal ?? undefined, timeout: Math.ceil(timeoutMs) + 5000 },
					(err, _stdout, stderr) => {
						if (!err) return resolve();
						const code = (err as { code?: unknown }).code;
						if (code === "ENOENT") return reject(new Error(`fetchContent.curl command not found: ${command[0]}`));
						const detail = String(stderr).trim().split("\n").pop() || err.message;
						reject(
							new Error(
								`curl failed (${typeof code === "number" ? `exit ${code}` : String(code ?? err.name)}): ${detail}`,
							),
						);
					},
				);
			});
			const { status, headers } = lastResponseHead(await readFile(headerFile, "utf8"));
			if (!Number.isInteger(status) || status < 200 || status > 599) {
				throw new Error("curl failed: no HTTP status in the response");
			}
			const body = status === 204 || status === 304 ? null : await readFile(bodyFile).catch(() => Buffer.alloc(0));
			return new Response(body, { status, headers });
		} finally {
			await rm(dir, { recursive: true, force: true });
		}
	};
}
