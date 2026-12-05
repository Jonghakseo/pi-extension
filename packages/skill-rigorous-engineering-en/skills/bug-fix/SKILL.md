---
name: bug-fix
description: "Use when reproducing a bug whose cause is not yet known, finding its root cause, and fixing it."
license: MIT (adapted from pstack by Lauren Tan, MIT; see LICENSE in the package root)
compatibility: No tool is required. With a `subagent` tool, delegate tracing, implementation, and verification; without it, run the same procedure yourself. Reproducing in a UI or a CLI needs a skill or tool that can drive that surface.
---

# bug-fix

Be scientific. Every line that ships must trace back to runtime evidence. A belt-and-suspenders addition that "might help" is a hypothesis, not a fix, so it does not ship. When evidence refutes a hypothesis, revert what that hypothesis put in. Ship only the smallest change the evidence supports.

You own this task. Even when you delegate the investigation and the fix to subagents, you plan, review, and verify yourself.

Do not use this for a one-line fix whose cause is obvious. When you need a diagnosis and no fix, follow [references/forensics.md](references/forensics.md).

## Procedure

When a to-do list tool (`todo_write` or similar) is available, first copy the six steps below into it as they are.

### 1. Reproduce it yourself

Reproduce the bug yourself on the very surface where it appears (UI, CLI, API, service). Use a skill or tool that can drive that surface. `tmux-terminal` is such a skill for a terminal, `chrome-cdp` or Picky's `picky-chrome` for a browser, and Picky's `picky-device` for other Mac apps.

- Do it yourself even when a debugging procedure or an instrumentation guide says to ask the user to reproduce. Ask the user only after going as far as your means of driving the surface can go, and only when you can state the specific reason the target is out of reach.
- If it does not reproduce directly, synthesize the trigger, tighten the conditions, or instrument until it fires.

### 2. Binary-search the cause

Form candidate hypotheses and eliminate them until one remains.

- Trace the affected subsystem. For a regression, read the git record (the related commits and PR discussions) for what changed, when, and why, and start the hypotheses from there.
- Each pass, take the split that cuts away the most of the remaining problem space, get runtime evidence, and eliminate the hypotheses that evidence rules out.
- When program state is unclear, add instrumentation or logging and read it while the code actually runs. Do not guess.
- Confirm the surviving mechanism with runtime evidence before you design the fix.

When two or more fixes that share one premise fail the same check, suspect the premise, not the fixes. Write down the one sentence the failed fixes all assumed, find an observation that would come out differently if that premise were false, and make it before the next fix.

### 3. Plan the fix

- The place to fix is where the system first went wrong, not where the symptom surfaced. If the state that triggered the symptom is legitimate, handle it where the code broke. If it is a state that should not exist, fix the place that produced it. Guards, retries, swallowed errors, clamped values, and discarded state hide the bug.
- Find the other places that have the same fault.
- If the fix crosses a function boundary, settle the shape (types, signatures, module boundaries) before the code. When the `architect` skill is available, follow its procedure.
- When you delegate the implementation, give a specific scope. File paths, the mechanism to fix, and the repro that must pass.

### 4. Verify on the same surface

The original repro must now pass. "Inconclusive" and a check made on a different surface are not a pass. Mark them as such. Unit tests show how a branch behaves. They do not show that the bug is gone.

### 5. Land the failing repro before the fix

Split the commits so that the failing repro comes before the fix in git history. When there is a local test path that is cheap to run, or the user explicitly asked for TDD, a failing test, or a regression test, follow the order in [references/tdd.md](references/tdd.md). When the user did not ask and the test is expensive, the integration scope is wide, or the path is unclear, skip that order.

### 6. Wrap up

Follow the project's rules for commits, branches, and PRs. Do not push or open a PR unless the user asked.

## When you use subagents

This applies only when a `subagent` tool is available. Call `subagent help` first if the interface is unclear, and `subagent agents` if the roles are unclear. Without the tool, do every step yourself. [references/setup.md](references/setup.md) shows how to install the tool.

| Work to delegate | Role |
| --- | --- |
| Tracing the subsystem, researching the git record | `searcher` |
| Adding instrumentation, implementing the fix | `worker` |
| Independent verification of the repro and of the fix | `verifier` |

- Every time you delegate, write the goal on the first line, then the scope and the pass criteria. Put long context in a file and give its path.
- A subagent's result is your responsibility. Read the diff yourself and write the summary yourself. Do not take a subagent's self-report as evidence.
- To have a fix fixed again, to give follow-up work, or to retry, start a new subagent and give it the original instructions, every later instruction, and the earlier agent's report. If the earlier agent used a branch of its own, give that too. Continue an existing agent only when it holds state that is expensive to move (its own worktree, uncommitted changes, a process still running).

## Reply

Say what was broken, the root cause, the fix, and how you verified it. Paste the output of the failing repro and the output after it passed, as they are.
