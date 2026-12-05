---
name: perf
description: "Use when measuring something slow and fixing it, or when checking a performance number before reporting or comparing it."
license: MIT (adapted from pstack by Lauren Tan, MIT; see LICENSE in the package root)
compatibility: No tool is required. Use the profiler or measurement command that fits the target project's runtime. With a `subagent` tool, delegate the implementation and the parsing of large artifacts; without it, do them yourself.
---

# perf

You own the measurement. Plan, review, and verify the numbers yourself. Tie every fix to a measurement. Do not read source and draw a conclusion in place of measuring.

| What you are doing | Follow |
| --- | --- |
| Reporting a number you measured, comparing it, or deciding by it | [references/benchmark-checklist.md](references/benchmark-checklist.md) |
| Fixing a measured slowness once | "Fixing a slow spot" below |
| Raising one metric to a target over repeated attempts | [references/hillclimb.md](references/hillclimb.md) |

A process that keeps using CPU or leaks memory for a reason nobody knows needs a diagnosis first. When the `bug-fix` skill is available, follow its diagnosis procedure.

## Fixing a slow spot

When a to-do list tool (`todo_write` or similar) is available, first copy the five steps below into it as they are.

1. **Capture a baseline.** Get a trace or a measurement on the surface where the slowness appears. Vet the baseline, and every number after it, with [references/benchmark-checklist.md](references/benchmark-checklist.md).
2. **Trace the code to ground your hypotheses.** Do not claim a performance ceiling before running it. Try the following in order, cheapest first. Stop when an earlier one meets the target.
   1. Don't do it. Remove work whose result nobody uses, rather than making it cheaper.
   2. Do it, but don't do it again.
   3. Do it less.
   4. Do it later.
   5. Do it when the user is not looking.
   6. Do it concurrently.
   7. Do it cheaper.
3. **Plan the fix from the trace.** If the fix crosses a function boundary, settle the shape first. When the `architect` skill is available, follow its procedure. If you delegated the implementation, review the diff yourself. Capture the trace again after the fix. Verify one attempt before making the next.
4. **Parse the artifacts and compare them.** For example, load the JSON into sqlite and compare before and after. "Inconclusive" and a measurement made on a different surface are not a pass. Mark them as such.
5. **Cite the measurement.** Put the number the change rests on in the commit message or the PR description. Follow the project's rules for commits, branches, and PRs, and do not push or open a PR unless the user asked.

When the work is raising a metric steadily rather than one fix, follow [references/hillclimb.md](references/hillclimb.md).

## When you use subagents

This applies only when a `subagent` tool is available. Call `subagent help` first if the interface is unclear, and `subagent agents` if the roles are unclear. Without the tool, do every step yourself. [references/setup.md](references/setup.md) shows how to install the tool.

| Work to delegate | Role |
| --- | --- |
| Tracing code, parsing a large trace or profile | `searcher` |
| Implementing the fix | `worker` |
| An independent rerun of the before and after measurements | `verifier` |

A number a subagent reports is your responsibility too. Do not accept a number that arrives without its measurement command, run count, and range.

## Reply

Give the baseline number, the number after the fix, the difference, and the artifact paths.
