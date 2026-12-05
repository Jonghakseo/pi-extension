# Guard the Context Window

Apply when: context is filling up. Large outputs, long files, repeated reads, plans that fan out to several agents.

Send bulk work to subagents, and keep summaries in the main conversation, not the raw material.

Why: when context overflows, the quality of reasoning drops, compaction blurs the content, and progress stops.

- **Size the phases and cap the scope.** Limit the number of files each phase handles, set a turn budget, and count the context each mechanism itself takes (delegation, loaded skills, tool output).

When subagents are not available, write large output to a file and read only the part you need.
