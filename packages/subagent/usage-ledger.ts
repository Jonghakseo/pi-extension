/**
 * Records a subagent's model usage in the parent session.
 *
 * Subagents run in their own `pi` process and session, so the parent footer's
 * cost and `/session` stats never saw their tokens. Pi 1.8.0 added
 * `pi.appendUsage()` for exactly this; older hosts lack it and are skipped.
 */
import type { Message } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export const SUBAGENT_USAGE_KIND = "subagent";

/** Returns a sink that appends each finished subagent assistant message's usage, or undefined on hosts without `appendUsage`. */
export function createSubagentUsageSink(
	pi: ExtensionAPI,
	agentName: string,
	isActive: () => boolean = () => true,
): ((message: Message) => void) | undefined {
	// Peer range is `*`: hosts before 1.8.0 have no appendUsage.
	const appendUsage = (pi as Partial<Pick<ExtensionAPI, "appendUsage">>).appendUsage;
	if (typeof appendUsage !== "function") return undefined;
	return (message) => {
		if (message.role !== "assistant" || !message.usage || !isActive()) return;
		try {
			appendUsage.call(pi, {
				kind: SUBAGENT_USAGE_KIND,
				provider: message.provider,
				model: message.model,
				usage: message.usage,
				note: agentName,
			});
		} catch {
			// A replaced or shut-down parent session must not break the subagent run.
		}
	};
}
