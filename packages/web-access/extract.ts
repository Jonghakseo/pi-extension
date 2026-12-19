import { readFile, realpath, stat } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import pLimit from "p-limit";
import TurndownService from "turndown";
import { activityMonitor } from "./activity.js";
import { createCurlFetch, loadCurlCommand } from "./curl-transport.js";
import { sanitizeExtractedContents } from "./data-uri-sanitize.js";
import { extractGitHub } from "./github-extract.js";
import { extractGitHubIssuePr } from "./github-issue-pr.js";
import { extractPDFToMarkdown, isPDF } from "./pdf-extract.js";
import { extractRSCContent } from "./rsc-extract.js";
import { assertUrlAllowedByDomainPolicy, fetchRemoteUrl, validateRemoteUrl } from "./ssrf-protection.js";
import { formatSeconds, localFilePath } from "./utils.js";
import { extractVideoFrame, getLocalVideoDuration, isVideoFile } from "./video-extract.js";
import { extractYouTubeFrames, extractYouTubeTranscript, getYouTubeInfo, isYouTubeURL } from "./youtube-extract.js";

const DEFAULT_TIMEOUT_MS = 30000;
const CONCURRENT_LIMIT = 3;
const MAX_PDF_BYTES = 20 * 1024 * 1024;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
// Image types the model accepts; Pi's resizeImage shrinks them to fit its limits.
const SUPPORTED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const MAX_IMAGE_SIDE = 2000;
// Readability can keep one block of a page (a catalog's intro, a product page's cart drawer) and
// still pass the length floor. Defuddle runs when Readability's text covers under half of the
// page's visible text, and replaces it only with at least 1.5 times as much text. Upstream measured
// these on its issue #673 pages (coverage <= 0.25, gain >= 1.9) and on ordinary articles and docs
// (coverage >= 0.55, gain <= 1.2).
const DEFUDDLE_COVERAGE = 0.5;
const DEFUDDLE_MIN_GAIN = 1.5;

// "Blocked" and "Hostname not allowed" come from the SSRF guard and domain policy.
// A hosted fallback would fetch the same target, so they must not be retried.
const NON_RECOVERABLE_ERRORS = [
	"Unsupported content type",
	"Unsupported image type",
	"Could not decode image",
	"Image fetch failed",
	"Response too large",
	"Blocked ",
	"Hostname not allowed",
	"Failed to parse ",
];
const MIN_USEFUL_CONTENT = 500;

function errorMessage(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

function isConfigParseError(err: unknown): boolean {
	return errorMessage(err).startsWith("Failed to parse ");
}

function isAbortError(err: unknown): boolean {
	return errorMessage(err).toLowerCase().includes("abort");
}

function abortedResult(url: string): ExtractedContent {
	return { url, title: "", content: "", error: "Aborted" };
}

const turndown = new TurndownService({
	headingStyle: "atx",
	codeBlockStyle: "fenced",
});

const fetchLimit = pLimit(CONCURRENT_LIMIT);

export interface VideoFrame {
	data: string;
	mimeType: string;
	timestamp: string;
}

export type FrameData = { data: string; mimeType: string };
export type FrameResult = FrameData | { error: string };

export interface ExtractedContent {
	url: string;
	title: string;
	content: string;
	error: string | null;
	thumbnail?: { data: string; mimeType: string };
	frames?: VideoFrame[];
	duration?: number;
}

export type FetchMode = "readable" | "raw";

export interface ExtractOptions {
	timeoutMs?: number;
	mode?: FetchMode;
	timestamp?: string;
	frames?: number;
}

const JINA_READER_BASE = "https://r.jina.ai/";
const JINA_TIMEOUT_MS = 30000;
// One URL gets 1.5 times the direct-fetch timeout in all (45s by default): Node's fetch first, then
// curl for at most a third of that timeout (10s; successful curl reads took under 3s when measured),
// then Jina with whatever time is left.
const URL_BUDGET_FACTOR = 1.5;
const CURL_TIMEOUT_SHARE = 1 / 3;

async function extractWithJinaReader(
	url: string,
	signal?: AbortSignal,
	timeoutMs = JINA_TIMEOUT_MS,
): Promise<ExtractedContent | null> {
	const jinaUrl = JINA_READER_BASE + url;

	const activityId = activityMonitor.logStart({ type: "api", query: `jina: ${url}` });

	try {
		const res = await fetch(jinaUrl, {
			headers: {
				Accept: "text/markdown",
				"X-No-Cache": "true",
			},
			signal: AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : [])]),
		});

		if (!res.ok) {
			activityMonitor.logComplete(activityId, res.status);
			return null;
		}

		const content = await res.text();
		activityMonitor.logComplete(activityId, res.status);

		const contentStart = content.indexOf("Markdown Content:");
		if (contentStart < 0) {
			return null;
		}

		const markdownPart = content.slice(contentStart + 17).trim(); // 17 = "Markdown Content:".length

		// Check for failed JS rendering or minimal content
		if (
			markdownPart.length < 100 ||
			markdownPart.startsWith("Loading...") ||
			markdownPart.startsWith("Please enable JavaScript")
		) {
			return null;
		}

		const title = extractHeadingTitle(markdownPart) ?? (new URL(url).pathname.split("/").pop() || url);
		return { url, title, content: markdownPart, error: null };
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		if (message.toLowerCase().includes("abort")) {
			activityMonitor.logComplete(activityId, 0);
		} else {
			activityMonitor.logError(activityId, message);
		}
		return null;
	}
}

function parseTimestamp(ts: string): number | null {
	const num = Number(ts);
	if (!Number.isNaN(num) && num >= 0) return Math.floor(num);
	const parts = ts.split(":").map(Number);
	if (parts.some((p) => Number.isNaN(p) || p < 0)) return null;
	if (parts.length === 3) return Math.floor(parts[0] * 3600 + parts[1] * 60 + parts[2]);
	if (parts.length === 2) return Math.floor(parts[0] * 60 + parts[1]);
	return null;
}

type TimestampSpec = { type: "single"; seconds: number } | { type: "range"; start: number; end: number };

function parseTimestampSpec(ts: string): TimestampSpec | null {
	const dashIdx = ts.indexOf("-", 1);
	if (dashIdx > 0) {
		const start = parseTimestamp(ts.slice(0, dashIdx));
		const end = parseTimestamp(ts.slice(dashIdx + 1));
		if (start !== null && end !== null && end > start) return { type: "range", start, end };
	}
	const seconds = parseTimestamp(ts);
	return seconds !== null ? { type: "single", seconds } : null;
}

const DEFAULT_RANGE_FRAMES = 6;
const MIN_FRAME_INTERVAL = 5;

function computeRangeTimestamps(start: number, end: number, maxFrames: number = DEFAULT_RANGE_FRAMES): number[] {
	if (maxFrames <= 1) return [start];
	const duration = end - start;
	const idealInterval = duration / (maxFrames - 1);
	if (idealInterval < MIN_FRAME_INTERVAL) {
		const timestamps: number[] = [];
		for (let t = start; t <= end && timestamps.length < maxFrames; t += MIN_FRAME_INTERVAL) {
			timestamps.push(t);
		}
		return timestamps;
	}
	return Array.from({ length: maxFrames }, (_, i) => Math.round(start + i * idealInterval));
}

function buildFrameResult(
	url: string,
	label: string,
	requestedCount: number,
	frames: VideoFrame[],
	error: string | null,
	duration?: number,
): ExtractedContent {
	if (frames.length === 0) {
		const msg = error ?? "Frame extraction failed";
		return { url, title: `Frames ${label} (0/${requestedCount})`, content: msg, error: msg };
	}
	return {
		url,
		title: `Frames ${label} (${frames.length}/${requestedCount})`,
		content: `${frames.length} frames extracted from ${label}`,
		error: null,
		frames,
		duration,
	};
}

async function extractLocalFrames(
	filePath: string,
	timestamps: number[],
): Promise<{ frames: VideoFrame[]; error: string | null }> {
	const results = await Promise.all(
		timestamps.map(async (t) => {
			const frame = await extractVideoFrame(filePath, t);
			if ("error" in frame) return { error: frame.error };
			return { ...frame, timestamp: formatSeconds(t) };
		}),
	);
	const frames = results.filter((f): f is VideoFrame => "data" in f);
	const firstError = results.find((f): f is { error: string } => "error" in f);
	return { frames, error: frames.length === 0 && firstError ? firstError.error : null };
}

function safeVideoInfo(url: string): { info: ReturnType<typeof isVideoFile>; error?: string } {
	try {
		return { info: isVideoFile(url) };
	} catch (err) {
		return { info: null, error: errorMessage(err) };
	}
}

export async function extractContent(
	url: string,
	signal?: AbortSignal,
	options?: ExtractOptions,
): Promise<ExtractedContent> {
	if (signal?.aborted) {
		return { url, title: "", content: "", error: "Aborted" };
	}

	if (options?.mode === "raw") {
		return extractRaw(url, signal, options);
	}

	// Hostname policy applies to every http(s) target, including YouTube frame requests.
	// Local file paths do not parse as URLs and are not subject to it.
	let parsedUrl: URL | null = null;
	try {
		parsedUrl = new URL(url);
	} catch {}
	if (parsedUrl) {
		try {
			assertUrlAllowedByDomainPolicy(parsedUrl);
		} catch (err) {
			return { url, title: "", content: "", error: errorMessage(err) };
		}
	}

	if (options?.frames && !options.timestamp) {
		const frameCount = options.frames;
		const ytInfo = isYouTubeURL(url);
		if (ytInfo.isYouTube && ytInfo.videoId) {
			const videoInfo = await getYouTubeInfo(ytInfo.videoId, signal);
			if ("error" in videoInfo) {
				return { url, title: "Frames", content: videoInfo.error, error: videoInfo.error };
			}
			if (videoInfo.duration === null) {
				const error = "Cannot determine video duration. Use a timestamp range instead.";
				return { url, title: "Frames", content: error, error };
			}
			const dur = Math.floor(videoInfo.duration);
			const timestamps = computeRangeTimestamps(0, dur, frameCount);
			const result = await extractYouTubeFrames(ytInfo.videoId, timestamps, videoInfo.duration, signal);
			const label = `${formatSeconds(0)}-${formatSeconds(dur)}`;
			return buildFrameResult(url, label, timestamps.length, result.frames, result.error, videoInfo.duration);
		}

		const localVideo = safeVideoInfo(url);
		if (localVideo.error) {
			return { url, title: "", content: "", error: localVideo.error };
		}
		if (localVideo.info) {
			const durationResult = await getLocalVideoDuration(localVideo.info.absolutePath);
			if (typeof durationResult !== "number") {
				return { url, title: "Frames", content: durationResult.error, error: durationResult.error };
			}
			const dur = Math.floor(durationResult);
			const timestamps = computeRangeTimestamps(0, dur, frameCount);
			const result = await extractLocalFrames(localVideo.info.absolutePath, timestamps);
			const label = `${formatSeconds(0)}-${formatSeconds(dur)}`;
			return buildFrameResult(url, label, timestamps.length, result.frames, result.error, durationResult);
		}

		return { url, title: "", content: "", error: "Frame extraction only works with YouTube and local video files" };
	}

	if (options?.timestamp) {
		const spec = parseTimestampSpec(options.timestamp);
		if (!spec) {
			return {
				url,
				title: "",
				content: "",
				error: `Invalid timestamp format: "${options.timestamp}". Use "H:MM:SS", "MM:SS", "85", or "start-end".`,
			};
		}

		const frameCount = options.frames;
		const ytInfo = isYouTubeURL(url);
		if (ytInfo.isYouTube && ytInfo.videoId) {
			const videoInfo = await getYouTubeInfo(ytInfo.videoId, signal);
			if ("error" in videoInfo) {
				if (spec.type === "range") {
					const label = `${formatSeconds(spec.start)}-${formatSeconds(spec.end)}`;
					return { url, title: `Frames ${label}`, content: videoInfo.error, error: videoInfo.error };
				}
				if (frameCount) {
					const end = spec.seconds + (frameCount - 1) * MIN_FRAME_INTERVAL;
					const label = `${formatSeconds(spec.seconds)}-${formatSeconds(end)}`;
					return { url, title: `Frames ${label}`, content: videoInfo.error, error: videoInfo.error };
				}
				return { url, title: `Frame at ${options.timestamp}`, content: videoInfo.error, error: videoInfo.error };
			}
			const duration = videoInfo.duration;

			if (spec.type === "range") {
				const label = `${formatSeconds(spec.start)}-${formatSeconds(spec.end)}`;
				if (duration !== null && spec.end > duration) {
					const error = `Timestamp ${formatSeconds(spec.end)} exceeds video duration (${formatSeconds(Math.floor(duration))})`;
					return { url, title: `Frames ${label}`, content: error, error };
				}
				const timestamps = frameCount
					? computeRangeTimestamps(spec.start, spec.end, frameCount)
					: computeRangeTimestamps(spec.start, spec.end);
				const result = await extractYouTubeFrames(ytInfo.videoId, timestamps, duration, signal);
				return buildFrameResult(url, label, timestamps.length, result.frames, result.error, duration ?? undefined);
			}

			if (frameCount) {
				const end = spec.seconds + (frameCount - 1) * MIN_FRAME_INTERVAL;
				const label = `${formatSeconds(spec.seconds)}-${formatSeconds(end)}`;
				if (duration !== null && end > duration) {
					const error = `Timestamp ${formatSeconds(end)} exceeds video duration (${formatSeconds(Math.floor(duration))})`;
					return { url, title: `Frames ${label}`, content: error, error };
				}
				const timestamps = computeRangeTimestamps(spec.seconds, end, frameCount);
				const result = await extractYouTubeFrames(ytInfo.videoId, timestamps, duration, signal);
				return buildFrameResult(url, label, timestamps.length, result.frames, result.error, duration ?? undefined);
			}

			if (duration !== null && spec.seconds > duration) {
				const error = `Timestamp ${formatSeconds(spec.seconds)} exceeds video duration (${formatSeconds(Math.floor(duration))})`;
				return { url, title: `Frame at ${options.timestamp}`, content: error, error };
			}
			const { frames, error } = await extractYouTubeFrames(ytInfo.videoId, [spec.seconds], duration, signal);
			const frame = frames[0];
			if (!frame) {
				const message = error ?? "Frame extraction failed";
				return { url, title: `Frame at ${options.timestamp}`, content: message, error: message };
			}
			return {
				url,
				title: `Frame at ${options.timestamp}`,
				content: `Video frame at ${options.timestamp}`,
				error: null,
				thumbnail: { data: frame.data, mimeType: frame.mimeType },
			};
		}

		const localVideo = safeVideoInfo(url);
		if (localVideo.error) {
			return { url, title: "", content: "", error: localVideo.error };
		}
		if (localVideo.info) {
			if (spec.type === "range") {
				const timestamps = frameCount
					? computeRangeTimestamps(spec.start, spec.end, frameCount)
					: computeRangeTimestamps(spec.start, spec.end);
				const result = await extractLocalFrames(localVideo.info.absolutePath, timestamps);
				const label = `${formatSeconds(spec.start)}-${formatSeconds(spec.end)}`;
				return buildFrameResult(url, label, timestamps.length, result.frames, result.error);
			}

			if (frameCount) {
				const end = spec.seconds + (frameCount - 1) * MIN_FRAME_INTERVAL;
				const timestamps = computeRangeTimestamps(spec.seconds, end, frameCount);
				const result = await extractLocalFrames(localVideo.info.absolutePath, timestamps);
				const label = `${formatSeconds(spec.seconds)}-${formatSeconds(end)}`;
				return buildFrameResult(url, label, timestamps.length, result.frames, result.error);
			}

			const frame = await extractVideoFrame(localVideo.info.absolutePath, spec.seconds);
			if ("error" in frame) {
				return { url, title: `Frame at ${options.timestamp}`, content: frame.error, error: frame.error };
			}
			return {
				url,
				title: `Frame at ${options.timestamp}`,
				content: `Video frame at ${options.timestamp}`,
				error: null,
				thumbnail: frame,
			};
		}

		return { url, title: "", content: "", error: "Timestamp extraction only works with YouTube and local video files" };
	}

	const localVideo = safeVideoInfo(url);
	if (localVideo.error) {
		return { url, title: "", content: "", error: localVideo.error };
	}
	if (localVideo.info) {
		return {
			url,
			title: "",
			content: "",
			error: "Video content analysis is unavailable. Use timestamp or frames to extract images.",
		};
	}

	const localPath = localFilePath(url);
	if (localPath && /\.pdf$/i.test(localPath)) {
		return extractLocalPdf(url, resolve(localPath));
	}

	if (!parsedUrl) {
		return { url, title: "", content: "", error: "Invalid URL" };
	}

	// A broken fetchContent.curl setting fails every fetch at once, like the other fetch settings,
	// instead of only when Node's fetch happens to fail.
	let curlCommand: string[] | null;
	try {
		curlCommand = loadCurlCommand();
	} catch (err) {
		return { url, title: "", content: "", error: errorMessage(err) };
	}

	try {
		// PR and issue URLs go through gh api; null (gh missing or failing) falls through to HTTP.
		const prIssueResult = await extractGitHubIssuePr(url, signal);
		if (prIssueResult) return prIssueResult;
		if (signal?.aborted) return abortedResult(url);
		const ghResult = await extractGitHub(url, signal);
		if (ghResult) return ghResult;
		if (signal?.aborted) return abortedResult(url);
	} catch (err) {
		const message = errorMessage(err);
		if (isAbortError(err)) return abortedResult(url);
		if (isConfigParseError(err)) {
			return { url, title: "", content: "", error: message };
		}
	}

	const youTube = isYouTubeURL(url);
	if (youTube.isYouTube && youTube.videoId) {
		return extractYouTubeTranscript(url, youTube.videoId, signal);
	}

	if (signal?.aborted) return abortedResult(url);

	const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
	const deadline = Date.now() + timeoutMs * URL_BUDGET_FACTOR;
	let httpResult = await extractViaHttp(url, signal, options);

	if (signal?.aborted) return abortedResult(url);
	if (!httpResult.error) return httpResult;
	if (NON_RECOVERABLE_ERRORS.some((prefix) => httpResult.error?.startsWith(prefix))) return httpResult;

	// fetchContent.curl: a second direct attempt that connects the way a browser does.
	// A PDF that was received but could not be read would fail the same way through curl.
	const curlTimeoutMs = Math.floor(Math.min(timeoutMs * CURL_TIMEOUT_SHARE, deadline - Date.now()));
	if (curlCommand && curlTimeoutMs > 0 && !httpResult.error.startsWith("PDF extraction failed")) {
		const curlFetch = createCurlFetch(curlCommand, curlTimeoutMs, MAX_PDF_BYTES);
		const curlResult = await extractViaHttp(url, signal, { ...options, timeoutMs: curlTimeoutMs }, true, curlFetch);
		if (signal?.aborted) return abortedResult(url);
		if (!curlResult.error) return curlResult;
		httpResult = { ...httpResult, error: `${httpResult.error} (curl: ${curlResult.error})` };
	}

	// Jina fetches the target from its own network, so only hand it URLs that are
	// public. ssrf.allowRanges exempts internal addresses for direct fetches, but
	// must never send an internal URL to a third party, so it is ignored here.
	try {
		await validateRemoteUrl(url, { allowRanges: [] });
	} catch {
		return httpResult;
	}
	const jinaTimeoutMs = Math.min(JINA_TIMEOUT_MS, deadline - Date.now());
	if (jinaTimeoutMs <= 0) return httpResult;
	const jinaResult = await extractWithJinaReader(url, signal, jinaTimeoutMs);
	if (jinaResult) return jinaResult;
	if (signal?.aborted) return abortedResult(url);

	if (signal?.aborted) return abortedResult(url);
	return httpResult;
}

async function extractLocalPdf(url: string, resolvedPath: string): Promise<ExtractedContent> {
	// The real path names the copy, so a file reached through a linked folder keeps one copy.
	const path = await realpath(resolvedPath).catch(() => resolvedPath);
	try {
		const info = await stat(path).catch(() => null);
		if (!info?.isFile()) return { url, title: "", content: "", error: `File not found: ${path}` };
		if (info.size > MAX_PDF_BYTES) {
			return {
				url,
				title: "",
				content: "",
				error: `PDF too large (${Math.round(info.size / 1024 / 1024)}MB, max 20MB)`,
			};
		}
		const buffer = await readFile(path);
		const bytes = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
		// The title falls back to the name the caller used, not the link target's.
		const fallbackTitle = basename(resolvedPath).replace(/\.pdf$/i, "");
		const result = await extractPDFToMarkdown(bytes, path, { fallbackTitle });
		return { url, title: result.title, content: pdfContent(result.outputPath, result.content), error: null };
	} catch (err) {
		return { url, title: "", content: "", error: `PDF extraction failed: ${errorMessage(err)}` };
	}
}

function pdfContent(outputPath: string, markdown: string): string {
	return `PDF extracted and saved to: ${outputPath}\n\n${markdown}`;
}

// Defuddle reports parse and markdown-conversion problems on the console, which would print over
// Pi's UI. The console stays silent while any extraction is inside Defuddle; up to CONCURRENT_LIMIT
// run at once, so only the first to enter saves the console and only the last to leave restores it.
let consoleMuteDepth = 0;
let savedConsole: Pick<Console, "error" | "log" | "warn"> | null = null;

function muteConsole(): void {
	if (consoleMuteDepth++ > 0) return;
	// biome-ignore lint/suspicious/noConsole: saved only to restore it after silencing Defuddle.
	savedConsole = { error: console.error, log: console.log, warn: console.warn };
	console.error = () => {};
	console.log = () => {};
	console.warn = () => {};
}

function unmuteConsole(): void {
	if (--consoleMuteDepth > 0 || !savedConsole) return;
	console.error = savedConsole.error;
	console.log = savedConsole.log;
	console.warn = savedConsole.warn;
	savedConsole = null;
}

/** Defuddle's markdown for the page, or null when it fails or finds nothing. */
async function extractWithDefuddle(html: string, url: string): Promise<{ title: string; content: string } | null> {
	try {
		const { Defuddle } = await import("defuddle/node");
		const { document } = parseHTML(html);
		Object.defineProperty(document, "location", { value: new URL(url), configurable: true });
		// Markdown conversion runs after Defuddle's parse resolves, so the whole call is silenced.
		muteConsole();
		let result: Awaited<ReturnType<typeof Defuddle>>;
		try {
			result = await Defuddle(document as unknown as Document, url, { markdown: true, useAsync: false });
		} finally {
			unmuteConsole();
		}
		const content = typeof result.content === "string" ? result.content.trim() : "";
		// A failed markdown conversion returns the page's HTML behind this notice.
		if (!content || content.startsWith("Partial conversion completed with errors")) return null;
		return { title: result.title ?? "", content };
	} catch {
		return null;
	}
}

/** Characters of text a reader sees, without scripts, styles and templates. */
function visibleTextLength(html: string): number {
	const { document } = parseHTML(html);
	for (const node of document.querySelectorAll("script, style, noscript, template")) node.remove();
	return (document.body?.textContent ?? "").replace(/\s+/g, " ").trim().length;
}

/** Markdown length as text, without image markup and link targets, so long URLs do not count as content. */
function markdownTextLength(markdown: string): number {
	return markdown
		.replace(/\]\([^)\s]*\)?/g, "]")
		.replace(/!\[[^\]]*\]?/g, "")
		.replace(/\s+/g, " ")
		.trim().length;
}

function isLikelyJSRendered(html: string): boolean {
	// Extract body content
	const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
	if (!bodyMatch) return false;

	const bodyHtml = bodyMatch[1];

	// Strip tags to get text content
	const textContent = bodyHtml
		.replace(/<script[\s\S]*?<\/script>/gi, "")
		.replace(/<style[\s\S]*?<\/style>/gi, "")
		.replace(/<[^>]+>/g, "")
		.replace(/\s+/g, " ")
		.trim();

	// Count scripts
	const scriptCount = (html.match(/<script/gi) || []).length;

	// Heuristic: little text content but many scripts suggests JS rendering
	return textContent.length < 500 && scriptCount > 3;
}

// Servers that support markdown content negotiation (Cloudflare Markdown for
// Agents, Mintlify, Vercel) return markdown directly; others see the same
// HTML preference order a browser would send.
const BROWSER_USER_AGENT =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";
const BROWSER_ACCEPT =
	"text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8";
const MARKDOWN_FIRST_ACCEPT =
	"text/markdown,text/html;q=0.9,application/xhtml+xml;q=0.9,application/xml;q=0.8,image/avif;q=0.9,image/webp;q=0.9,image/apng;q=0.9,*/*;q=0.7";

const RAW_MAX_BYTES = 5 * 1024 * 1024;

function isTextContentType(contentType: string): boolean {
	const mimeType = contentType.split(";", 1)[0]?.trim().toLowerCase() ?? "";
	return (
		mimeType.startsWith("text/") ||
		mimeType === "application/json" ||
		mimeType === "application/xml" ||
		mimeType === "application/xhtml+xml" ||
		mimeType === "application/javascript" ||
		mimeType === "application/x-javascript" ||
		mimeType === "application/x-ndjson" ||
		mimeType === "application/yaml" ||
		mimeType.endsWith("+json") ||
		mimeType.endsWith("+xml")
	);
}

async function readTextWithLimit(response: Response, maxBytes: number): Promise<string> {
	const buffer = await readBytesWithLimit(response, maxBytes);
	const charset = response.headers.get("content-type")?.match(/charset\s*=\s*["']?([^;"'\s]+)/i)?.[1];
	try {
		return new TextDecoder(charset || "utf-8").decode(buffer);
	} catch {
		return new TextDecoder("utf-8").decode(buffer);
	}
}

/** PDF readers accept the `%PDF-` header anywhere in the first 1024 bytes, after stray leading bytes. */
function hasPdfSignature(bytes: Uint8Array): boolean {
	return new TextDecoder("latin1").decode(bytes.subarray(0, 1024)).includes("%PDF-");
}

async function readBytesWithLimit(response: Response, maxBytes: number): Promise<Uint8Array> {
	const tooLarge = () => new Error(`Response too large (${Math.round(maxBytes / 1024 / 1024)}MB)`);
	const reader = response.body?.getReader();
	let buffer: Uint8Array;
	if (!reader) {
		buffer = new Uint8Array(await response.arrayBuffer());
		if (buffer.byteLength > maxBytes) throw tooLarge();
	} else {
		const chunks: Uint8Array[] = [];
		let total = 0;
		try {
			while (true) {
				const { done, value } = await reader.read();
				if (done) break;
				if (!value) continue;
				total += value.byteLength;
				if (total > maxBytes) {
					await reader.cancel();
					throw tooLarge();
				}
				chunks.push(value);
			}
		} finally {
			reader.releaseLock();
		}
		buffer = new Uint8Array(total);
		let offset = 0;
		for (const chunk of chunks) {
			buffer.set(chunk, offset);
			offset += chunk.byteLength;
		}
	}
	return buffer;
}

async function imageResult(url: string, bytes: Uint8Array, mimeType: string): Promise<ExtractedContent> {
	// Pi provides the resizer; it is loaded on first use, like Pi does for its own image reads.
	const { resizeImage } = await import("@earendil-works/pi-coding-agent");
	const resized = await resizeImage(bytes, mimeType, { maxWidth: MAX_IMAGE_SIDE, maxHeight: MAX_IMAGE_SIDE });
	if (!resized) return { url, title: "", content: "", error: `Could not decode image: ${mimeType}` };
	const fileName = new URL(url).pathname.split("/").pop() ?? "";
	let title = fileName;
	try {
		title = decodeURIComponent(fileName);
	} catch {}
	return {
		url,
		title: title || url,
		content: `Image fetched (${resized.width}×${resized.height}, ${resized.mimeType})`,
		error: null,
		thumbnail: { data: resized.data, mimeType: resized.mimeType },
	};
}

// mode: "raw" returns the server's own text body untouched. It asks for the
// normal browser representation (no markdown preference) and skips the
// GitHub/YouTube/video handlers, Readability, and the Jina fallback.
async function extractRaw(url: string, signal?: AbortSignal, options?: ExtractOptions): Promise<ExtractedContent> {
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return { url, title: "", content: "", error: "Invalid URL" };
	}
	if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
		return { url, title: "", content: "", error: "Raw mode only supports http(s) URLs" };
	}

	const activityId = activityMonitor.logStart({ type: "fetch", url });
	const controller = new AbortController();
	const timeoutId = setTimeout(() => controller.abort(), options?.timeoutMs ?? DEFAULT_TIMEOUT_MS);
	const onAbort = () => controller.abort();
	signal?.addEventListener("abort", onAbort);

	try {
		const response = await fetchRemoteUrl(url, {
			signal: controller.signal,
			headers: {
				"User-Agent": BROWSER_USER_AGENT,
				Accept: BROWSER_ACCEPT,
				"Accept-Language": "en-US,en;q=0.9",
				"Cache-Control": "no-cache",
			},
		});

		const contentType = response.headers.get("content-type") || "";
		const mimeType = contentType.split(";", 1)[0]?.trim().toLowerCase() ?? "";
		const contentLength = Number.parseInt(response.headers.get("content-length") ?? "", 10);
		if (Number.isFinite(contentLength) && contentLength > RAW_MAX_BYTES) {
			activityMonitor.logComplete(activityId, response.status);
			await response.body?.cancel().catch(() => {});
			return {
				url,
				title: "",
				content: "",
				error: `Response too large (${Math.round(contentLength / 1024 / 1024)}MB)`,
			};
		}
		if (!isTextContentType(contentType)) {
			activityMonitor.logComplete(activityId, response.status);
			await response.body?.cancel().catch(() => {});
			return {
				url,
				title: "",
				content: "",
				error: `Unsupported content type in raw mode: ${mimeType || "missing"}. Raw mode only returns text responses.`,
			};
		}

		const text = await readTextWithLimit(response, RAW_MAX_BYTES);
		activityMonitor.logComplete(activityId, response.status);
		const title = extractTextTitle(text, url);
		if (!response.ok) {
			return { url, title, content: text, error: `HTTP ${response.status}: ${response.statusText}` };
		}
		return { url, title, content: text, error: null };
	} catch (err) {
		const message = errorMessage(err);
		if (isAbortError(err)) {
			activityMonitor.logComplete(activityId, 0);
			if (signal?.aborted) return abortedResult(url);
		} else {
			activityMonitor.logError(activityId, message);
		}
		return { url, title: "", content: "", error: message };
	} finally {
		clearTimeout(timeoutId);
		signal?.removeEventListener("abort", onAbort);
	}
}

async function extractViaHttp(
	url: string,
	signal?: AbortSignal,
	options?: ExtractOptions,
	preferMarkdown = true,
	fetchImpl?: typeof fetch,
): Promise<ExtractedContent> {
	const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
	const activityId = activityMonitor.logStart({ type: "fetch", url });

	const controller = new AbortController();
	let timedOut = false;
	const timeoutId = setTimeout(() => {
		timedOut = true;
		controller.abort();
	}, timeoutMs);

	const onAbort = () => controller.abort();
	signal?.addEventListener("abort", onAbort);

	try {
		const response = await fetchRemoteUrl(
			url,
			{
				signal: controller.signal,
				headers: {
					"User-Agent": BROWSER_USER_AGENT,
					Accept: preferMarkdown ? MARKDOWN_FIRST_ACCEPT : BROWSER_ACCEPT,
					"Accept-Language": "en-US,en;q=0.9",
					"Cache-Control": "no-cache",
					"Sec-Fetch-Dest": "document",
					"Sec-Fetch-Mode": "navigate",
					"Sec-Fetch-Site": "none",
					"Sec-Fetch-User": "?1",
					"Upgrade-Insecure-Requests": "1",
				},
			},
			{ fetch: fetchImpl },
		);

		if (!response.ok) {
			await response.body?.cancel().catch(() => {});
			activityMonitor.logComplete(activityId, response.status);
			return {
				url,
				title: "",
				content: "",
				error: `HTTP ${response.status}: ${response.statusText}`,
			};
		}

		const contentLengthHeader = response.headers.get("content-length");
		const contentType = response.headers.get("content-type") || "";
		const mimeType = contentType.split(";", 1)[0]?.trim().toLowerCase() ?? "";
		const isPDFContent = isPDF(url, mimeType);
		const isImage = SUPPORTED_IMAGE_TYPES.has(mimeType);
		const maxResponseSize = isPDFContent ? MAX_PDF_BYTES : isImage ? MAX_IMAGE_BYTES : 5 * 1024 * 1024;
		if (contentLengthHeader) {
			const contentLength = parseInt(contentLengthHeader, 10);
			if (contentLength > maxResponseSize) {
				await response.body?.cancel().catch(() => {});
				activityMonitor.logComplete(activityId, response.status);
				return {
					url,
					title: "",
					content: "",
					error: `Response too large (${Math.round(contentLength / 1024 / 1024)}MB)`,
				};
			}
		}

		if (isPDFContent) {
			let bytes: Uint8Array;
			try {
				bytes = await readBytesWithLimit(response, MAX_PDF_BYTES);
			} catch (err) {
				const message = errorMessage(err);
				activityMonitor.logError(activityId, message);
				// Left unwrapped so the size limit stays a non-recoverable error; an interrupted download may succeed through curl.
				if (message.startsWith("Response too large")) return { url, title: "", content: "", error: message };
				return { url, title: "", content: "", error: `PDF download failed: ${message}` };
			}
			// A `.pdf` URL can answer with a bot check page; curl or Jina may still get the PDF.
			if (!hasPdfSignature(bytes)) {
				const error = `Expected a PDF but received ${mimeType || "unknown content"}`;
				activityMonitor.logError(activityId, error);
				return { url, title: "", content: "", error };
			}
			try {
				const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
				const result = await extractPDFToMarkdown(buffer, url);
				activityMonitor.logComplete(activityId, response.status);
				return { url, title: result.title, content: pdfContent(result.outputPath, result.content), error: null };
			} catch (err) {
				const message = err instanceof Error ? err.message : String(err);
				activityMonitor.logError(activityId, message);
				return { url, title: "", content: "", error: `PDF extraction failed: ${message}` };
			}
		}

		if (isImage) {
			try {
				const result = await imageResult(
					response.url || url,
					await readBytesWithLimit(response, MAX_IMAGE_BYTES),
					mimeType,
				);
				activityMonitor.logComplete(activityId, response.status);
				return { ...result, url };
			} catch (err) {
				const message = errorMessage(err);
				activityMonitor.logError(activityId, message);
				return { url, title: "", content: "", error: `Image fetch failed: ${message}` };
			}
		}

		// SVG is XML text, so it falls through to the text path below.
		if (mimeType.startsWith("image/") && mimeType !== "image/svg+xml") {
			activityMonitor.logComplete(activityId, response.status);
			await response.body?.cancel().catch(() => {});
			return {
				url,
				title: "",
				content: "",
				error: `Unsupported image type: ${mimeType}. PNG, JPEG, WebP and GIF are returned as images, SVG as text.`,
			};
		}

		if (
			mimeType === "application/octet-stream" ||
			mimeType.startsWith("audio/") ||
			mimeType.startsWith("video/") ||
			mimeType === "application/zip"
		) {
			activityMonitor.logComplete(activityId, response.status);
			await response.body?.cancel().catch(() => {});
			return {
				url,
				title: "",
				content: "",
				error: `Unsupported content type: ${mimeType}`,
			};
		}

		const text = await response.text();
		const isHTML = mimeType === "text/html" || mimeType === "application/xhtml+xml";

		if (!isHTML) {
			activityMonitor.logComplete(activityId, response.status);
			const title = extractTextTitle(text, url);
			const isMarkdown = mimeType === "text/markdown" || mimeType === "text/x-markdown";
			if (!isMarkdown || !preferMarkdown || text.trim().length >= MIN_USEFUL_CONTENT) {
				return { url, title, content: text, error: null };
			}
			// Very short negotiated markdown is often a stub. Ask again the way a
			// browser would; the markdown only fills in when that attempt has nothing.
			const normal = await extractViaHttp(url, signal, options, false, fetchImpl);
			if (signal?.aborted || normal.content.trim()) return normal;
			return { url, title, content: text, error: "Extracted content appears incomplete" };
		}

		const { document } = parseHTML(text);
		const reader = new Readability(document as unknown as Document);
		const article = reader.parse();

		if (!article) {
			const rscResult = extractRSCContent(text);
			if (rscResult) {
				activityMonitor.logComplete(activityId, response.status);
				return { url, title: rscResult.title, content: rscResult.content, error: null };
			}

			const defuddled = await extractWithDefuddle(text, url);
			activityMonitor.logComplete(activityId, response.status);
			if (defuddled && defuddled.content.length >= MIN_USEFUL_CONTENT) {
				return { url, title: defuddled.title, content: defuddled.content, error: null };
			}

			// Provide more specific error message
			const jsRendered = isLikelyJSRendered(text);
			const errorMsg = jsRendered
				? "Page appears to be JavaScript-rendered (content loads dynamically)"
				: "Could not extract readable content from HTML structure";

			return {
				url,
				title: "",
				content: "",
				error: errorMsg,
			};
		}

		const markdown = turndown.turndown(article.content ?? "");
		activityMonitor.logComplete(activityId, response.status);

		if (markdown.length < MIN_USEFUL_CONTENT) {
			const defuddled = await extractWithDefuddle(text, url);
			if (defuddled && defuddled.content.length >= MIN_USEFUL_CONTENT) {
				return { url, title: article.title || defuddled.title, content: defuddled.content, error: null };
			}
			return {
				url,
				title: article.title || "",
				content: markdown,
				error: isLikelyJSRendered(text)
					? "Page appears to be JavaScript-rendered (content loads dynamically)"
					: "Extracted content appears incomplete",
			};
		}

		const extractedText = markdownTextLength(markdown);
		if (extractedText < visibleTextLength(text) * DEFUDDLE_COVERAGE) {
			const defuddled = await extractWithDefuddle(text, url);
			if (defuddled && markdownTextLength(defuddled.content) >= extractedText * DEFUDDLE_MIN_GAIN) {
				return { url, title: article.title || defuddled.title, content: defuddled.content, error: null };
			}
		}

		return { url, title: article.title || "", content: markdown, error: null };
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		if (message.toLowerCase().includes("abort")) {
			activityMonitor.logComplete(activityId, 0);
		} else {
			activityMonitor.logError(activityId, message);
		}
		// Our own timer aborted the request; "aborted" alone would read like the user cancelled it.
		if (timedOut && !signal?.aborted) {
			return { url, title: "", content: "", error: `Timed out after ${Number((timeoutMs / 1000).toFixed(1))}s` };
		}
		return { url, title: "", content: "", error: message };
	} finally {
		clearTimeout(timeoutId);
		signal?.removeEventListener("abort", onAbort);
	}
}

export function extractHeadingTitle(text: string): string | null {
	const match = text.match(/^#{1,2}\s+(.+)/m);
	if (!match) return null;
	const cleaned = match[1].replace(/\*+/g, "").trim();
	return cleaned || null;
}

function extractTextTitle(text: string, url: string): string {
	return extractHeadingTitle(text) ?? (new URL(url).pathname.split("/").pop() || url);
}

export async function fetchAllContent(
	urls: string[],
	signal?: AbortSignal,
	options?: ExtractOptions,
): Promise<ExtractedContent[]> {
	const results = await Promise.all(urls.map((url) => fetchLimit(() => extractContent(url, signal, options))));
	// Raw mode promises the exact body, so it is the one path left untouched.
	if (options?.mode === "raw") return results;
	return sanitizeExtractedContents(results);
}
