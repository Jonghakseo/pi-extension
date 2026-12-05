---
name: refactor
description: "Use when refactoring: changing only the structure of code while its behavior stays the same."
license: MIT (adapted from pstack by Lauren Tan, MIT; see LICENSE in the package root)
compatibility: No tool is required. With a `subagent` tool, delegate mechanical edits and the equivalence check; without it, run the same procedure yourself.
---

# refactor

The structure changes and the behavior does not. What you protect is the behavior contract. This is distinct from feature work, which adds behavior, and from a bug fix, which corrects behavior.

If the cleanup reveals a missing feature or a real bug, split it out, and ship the structural change first against the contract you pinned. A redesign is allowed, but name it a redesign and treat it as feature work.

This procedure is for changes with a clear focus, from small to medium in size. Do not start structural work that is large or spans several areas with this procedure directly. First write a plan with explicit phase boundaries, check it with the user once, then proceed phase by phase, verifying each one.

## Procedure

When a to-do list tool (`todo_write` or similar) is available, first copy the eight steps below into it as they are.

1. **Pin the behavior contract first.** Trace the affected subsystem to learn the contract. Then, before touching structure, write one of a characterization test, a snapshot, or an equivalence harness that captures the current behavior. If the area has no coverage, build the pin first. A type check and a lint are not a pin.
2. **Name the structure the code is missing.** Write down what should stand in place of the scattered conditionals. A state machine, a typed model, a table or a registry, for example. Leave plain code alone when its shape is already clear and sits in one place. A reshape must delete branches or invalid states. It must not be a change that adds indirection.
3. **Write down the target shape.** State what the module layout, the types, and the call graph should be if this were built today. If the target crosses a function boundary, settle the shape before moving anything. When the `architect` skill is available, follow its procedure.
4. **Subtract before you add.** Before bringing in the new shape, delete dead code, collapse wrappers that have one caller, remove redundant validators, and delete orphan references. Ship the smallest change that reaches the target shape. Revert a speculative cleanup that "might help".
5. **Move in small steps that preserve behavior.** The pin must pass at every step.
   - When reshaping an internal API, migrate every caller and delete the old API in the same wave. Keep no compatibility shim, and do not let the old path live beside the new one.
   - A public API that outside users depend on, a stored data format, and a protocol are behavior to keep. Put them in the contract of step 1.
   - Every time you rename something, check it against the actual files. Usages left in strings, docs, and back-references drop out silently.
   - When you delegate mechanical edits, give a specific scope. File paths, the names being moved, and the behavior to keep.
6. **Prove on the real artifact that the behavior is unchanged.** "It compiles" is not proof. For a large reshape, run an equivalence check. One of a script that compares old output with new output, a recorded baseline replayed against the new code, or a smoke run on the surface concerned.
7. **Confirm it is worth keeping.** The measure of success is whether reader load went down. If neither the layers to trace from question to answer nor the hidden state to hold in your head went down anywhere, revert.
8. **Order the work as small commits.** A subtraction commit, then the reshape, then the cleanup that follows. Each piece must end with the pin passing before you go on to the next. Follow the project's rules for commits, branches, and PRs, and do not push or open a PR unless the user asked.

## When you use subagents

This applies only when a `subagent` tool is available. Call `subagent help` first if the interface is unclear, and `subagent agents` if the roles are unclear. Without the tool, do every step yourself. [references/setup.md](references/setup.md) shows how to install the tool.

| Work to delegate | Role |
| --- | --- |
| Tracing the subsystem to learn the contract | `searcher` |
| The mechanical edits of step 5 | `worker` |
| An independent run of the equivalence check of step 6 | `verifier` |

- Do not run workers that edit the same file at the same time.
- A subagent's result is your responsibility. Read the diff yourself, and run the pin yourself to confirm.

## Reply

Say which structure changed, the pin you held it against, the equivalence proof, how reader load went down, and what shipped and what was reverted. There must be no new behavior.
