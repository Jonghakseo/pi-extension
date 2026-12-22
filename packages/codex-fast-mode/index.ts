import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { openAICodexResponsesApi } from "@earendil-works/pi-ai/compat";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const { streamSimple: streamSimpleOpenAICodexResponses } = openAICodexResponsesApi();
const STATE_FILE = join(homedir(), ".pi", "agent", "state", "codex-fast-mode.json");
export const SUPPORTED_MODEL_IDS = [
	"gpt-5.6-luna",
	"gpt-5.6-sol",
	"gpt-5.6-terra",
	"gpt-6-astra",
	"gpt-6-luna",
	"gpt-6-sol",
	"gpt-6.1-sol",
	"gpt-6.1-terra",
	"gpt-6.2-astra",
	"gpt-6.2-sol",
	"gpt-6.3-astra",
] as const;
export const SUPPORTED_MODEL_ID = SUPPORTED_MODEL_IDS[0];
const SUPPORTED_MODEL_LABEL = "gpt-5.6, gpt-6, gpt-6.1, gpt-6.2, gpt-6.3";

type FastModeState = {
	enabled: boolean;
};

export function loadCodexFastModeState(): FastModeState {
	try {
		const raw = readFileSync(STATE_FILE, "utf8");
		const parsed = JSON.parse(raw);
		if (typeof parsed?.enabled === "boolean") {
			return { enabled: parsed.enabled };
		}
	} catch {
		// Ignore missing/corrupt state and fall back to default.
	}

	return { enabled: false };
}

export function isCodexFastModeEnabled(): boolean {
	return loadCodexFastModeState().enabled;
}

export function shouldUseCodexFastBadge(provider: string | undefined, modelId: string | undefined): boolean {
	return (
		provider === "openai-codex" && modelId !== undefined && isFastSupportedModel(modelId) && isCodexFastModeEnabled()
	);
}

function saveState(state: FastModeState): void {
	mkdirSync(dirname(STATE_FILE), { recursive: true });
	writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFastSupportedModel(modelId: string): boolean {
	return SUPPORTED_MODEL_IDS.includes(modelId as (typeof SUPPORTED_MODEL_IDS)[number]);
}

function parseCommandArg(args: string): "on" | "off" | "status" | "help" {
	const arg = args.trim().toLowerCase();
	if (arg === "on" || arg === "off" || arg === "status") return arg;
	return arg ? "help" : "status";
}

export default function codexFastMode(pi: ExtensionAPI) {
	pi.registerProvider("openai-codex", {
		api: "openai-codex-responses",
		streamSimple(model, context, options) {
			return streamSimpleOpenAICodexResponses(model as never, context, {
				...options,
				onPayload: async (payload, innerModel) => {
					const upstreamPayload =
						typeof options?.onPayload === "function"
							? ((await options.onPayload(payload, innerModel)) ?? payload)
							: payload;

					if (!isRecord(upstreamPayload)) return upstreamPayload;
					if (innerModel.provider !== "openai-codex") return upstreamPayload;
					if (!isFastSupportedModel(innerModel.id)) return upstreamPayload;

					const nextPayload = {
						...upstreamPayload,
						text: {
							...(isRecord(upstreamPayload.text) ? upstreamPayload.text : {}),
							verbosity: "low",
						},
					};

					if (!isCodexFastModeEnabled()) return nextPayload;

					return {
						...nextPayload,
						service_tier: "priority",
					};
				},
			});
		},
	});

	pi.registerCommand("codex-fast", {
		description: `Toggle Codex Fast Mode service tier injection for openai-codex/${SUPPORTED_MODEL_LABEL}`,
		getArgumentCompletions: (prefix) => {
			const options = ["on", "off", "status"];
			const filtered = options.filter((o) => o.startsWith(prefix.trim().toLowerCase()));
			return filtered.length > 0 ? filtered.map((o) => ({ value: o, label: o })) : null;
		},
		handler: async (args, ctx) => {
			const action = parseCommandArg(args);

			if (action === "help") {
				if (ctx.hasUI) {
					ctx.ui.notify("Usage: /codex-fast [on|off|status]", "info");
				}
				return;
			}

			if (action === "status") {
				if (ctx.hasUI) {
					ctx.ui.notify(
						`Codex Fast Mode: ${isCodexFastModeEnabled() ? "ON" : "OFF"} (always force text.verbosity=low; inject service_tier=priority when ON for openai-codex/${SUPPORTED_MODEL_LABEL})`,
						"info",
					);
				}
				return;
			}

			const nextState = { enabled: action === "on" };
			saveState(nextState);

			if (ctx.hasUI) {
				ctx.ui.notify(
					nextState.enabled
						? `Codex Fast Mode enabled (openai-codex/${SUPPORTED_MODEL_LABEL} → text.verbosity=low + service_tier=priority)`
						: `Codex Fast Mode disabled (text.verbosity=low still applies for openai-codex/${SUPPORTED_MODEL_LABEL})`,
					"info",
				);
			}
		},
	});
}
