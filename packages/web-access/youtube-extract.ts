import { execFile } from "node:child_process";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { VideoFrame } from "./extract.js";
import { formatSeconds, isTimeoutError, readExecError, trimErrorText } from "./utils.js";
import { extractVideoFrame } from "./video-extract.js";

const execFileAsync = promisify(execFile);

const YOUTUBE_REGEX =
	/(?:(?:www\.|m\.)?youtube\.com\/(?:watch\?.*v=|shorts\/|live\/|embed\/|v\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;

const INFO_TIMEOUT_MS = 60_000;
const SECTION_TIMEOUT_BASE_MS = 60_000;
const SECTION_TIMEOUT_PER_FRAME_MS = 15_000;
// Frames only need a legible picture; a short 720p (or smaller) video-only section downloads quickly.
const FRAME_FORMAT = "bv*[height<=720]/bv*/b";

export function isYouTubeURL(url: string): { isYouTube: boolean; videoId: string | null } {
	try {
		const parsed = new URL(url);
		if (parsed.pathname === "/playlist") {
			return { isYouTube: false, videoId: null };
		}
	} catch {}

	const match = url.match(YOUTUBE_REGEX);
	if (!match) return { isYouTube: false, videoId: null };
	return { isYouTube: true, videoId: match[1] };
}

/** What `yt-dlp -J` reports about a video, reduced to the fields this extension reads. */
export interface YouTubeInfo {
	title: string;
	duration: number | null;
}

function watchUrl(videoId: string): string {
	return `https://www.youtube.com/watch?v=${videoId}`;
}

function mapYtDlpError(err: unknown): string {
	const { code, stderr, message } = readExecError(err);
	if (code === "ENOENT") return "yt-dlp is not installed. Install with: brew install yt-dlp";
	if (isTimeoutError(err)) return "yt-dlp timed out fetching the video";
	const lower = stderr.toLowerCase();
	if (lower.includes("private")) return "Video is private or unavailable";
	if (lower.includes("sign in")) return "Video is age-restricted and requires authentication";
	if (lower.includes("not available")) return "Video is unavailable in your region or has been removed";
	if (lower.includes("live")) return "Cannot extract frames from a live stream";
	const snippet = trimErrorText(stderr || message);
	return snippet ? `yt-dlp failed: ${snippet}` : "yt-dlp failed";
}

async function runYtDlp(args: string[], timeout: number, signal?: AbortSignal): Promise<string> {
	const { stdout } = await execFileAsync("yt-dlp", args, {
		timeout,
		signal,
		encoding: "utf-8",
		maxBuffer: 64 * 1024 * 1024,
	});
	return stdout;
}

export async function getYouTubeInfo(videoId: string, signal?: AbortSignal): Promise<YouTubeInfo | { error: string }> {
	let stdout: string;
	try {
		stdout = await runYtDlp(["-J", "--no-warnings", "--no-playlist", watchUrl(videoId)], INFO_TIMEOUT_MS, signal);
	} catch (err) {
		return { error: mapYtDlpError(err) };
	}
	let raw: unknown;
	try {
		raw = JSON.parse(stdout);
	} catch {
		return { error: "yt-dlp failed: video info is not valid JSON" };
	}
	if (!raw || typeof raw !== "object") return { error: "yt-dlp failed: video info is not an object" };
	const info = raw as { title?: unknown; duration?: unknown };
	return {
		title: typeof info.title === "string" ? info.title : "",
		duration: typeof info.duration === "number" && Number.isFinite(info.duration) ? info.duration : null,
	};
}

/**
 * Frames come from one-second sections that yt-dlp downloads itself, not from a
 * stream URL handed to ffmpeg: YouTube answers 403 to stream URLs fetched outside
 * yt-dlp. One yt-dlp run downloads every section; ffmpeg then reads each section's
 * first frame, which is the frame at the requested time.
 */
export async function extractYouTubeFrames(
	videoId: string,
	timestamps: number[],
	duration: number | null,
	signal?: AbortSignal,
): Promise<{ frames: VideoFrame[]; error: string | null }> {
	// A section must start before the end, or yt-dlp writes nothing for it.
	const starts = timestamps.map((t) => (duration !== null ? Math.max(0, Math.min(t, Math.floor(duration) - 1)) : t));
	const dir = await mkdtemp(join(tmpdir(), "pi-yt-frames-"));
	try {
		const args = ["-q", "--no-warnings", "--no-playlist", "-f", FRAME_FORMAT];
		for (const start of new Set(starts)) args.push("--download-sections", `*${start}-${start + 1}`);
		args.push("-o", join(dir, "section-%(section_start)s.%(ext)s"), watchUrl(videoId));
		try {
			await runYtDlp(args, SECTION_TIMEOUT_BASE_MS + SECTION_TIMEOUT_PER_FRAME_MS * starts.length, signal);
		} catch (err) {
			return { frames: [], error: mapYtDlpError(err) };
		}

		const files = new Map<number, string>();
		for (const name of await readdir(dir)) {
			const match = name.match(/^section-(\d+(?:\.\d+)?)\./);
			if (match) files.set(Math.round(Number(match[1])), join(dir, name));
		}

		const frames: VideoFrame[] = [];
		let firstError: string | null = null;
		for (const start of starts) {
			const file = files.get(start);
			const frame = file ? await extractVideoFrame(file, 0) : { error: "yt-dlp wrote no section for this time" };
			if ("error" in frame) {
				firstError ??= frame.error;
				continue;
			}
			frames.push({ ...frame, timestamp: formatSeconds(start) });
		}
		return { frames, error: frames.length === 0 ? firstError : null };
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}
