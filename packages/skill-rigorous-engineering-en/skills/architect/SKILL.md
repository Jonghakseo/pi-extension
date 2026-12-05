---
name: architect
description: "Use when settling types, signatures, and module structure before writing non-trivial code, or when building several designs to compare."
license: MIT (adapted from pstack by Lauren Tan, MIT; see LICENSE in the package root)
compatibility: The sketch and prototype levels need no tool. The arena level needs a `subagent` tool, and uses git worktrees to keep code candidates apart.
---

# architect

Jumping straight into code sets the wrong shape in place. Settle the shape before writing code, and keep watching whether that shape holds while the implementation fills in.

Pick the level that fits the size of the decision. Each level down costs more.

| Level | When to use it | Follow |
| --- | --- | --- |
| Sketch | The default. Always do it for a change that crosses a function boundary. | "Sketch" below |
| Prototype | There is a fork that running something would settle | [references/prototype.md](references/prototype.md) |
| Arena | The design is large or contested, or the user asked for several designs to be compared | [references/arena.md](references/arena.md) |

An arena costs as much as it has candidates. When the conditions above do not hold, stop at the sketch. What an arena needs is in [references/setup.md](references/setup.md). For a fork that running something would settle, do not ask the user. Settle it with a prototype.

## Sketch

1. Trace every system the change touches.
2. Name the shape of the data before the logic. The core types, the access patterns, and the owner of each piece of state.
3. Sketch two different shapes. Write only types, signatures, and module boundaries, and no logic.
4. Pick the one that best satisfies the following.
   - Each piece of state has one owner.
   - Each task has one way of doing it.
   - Callers need to know the least.
5. If workarounds repeat, redesign instead of patching.

Whether you delegated the implementation or continue it yourself, watch for drift from the chosen shape while the implementation proceeds. When a reason to depart from it appears, fix the sketch first and write down that reason.

## Reply

Give the shapes you considered, the shape you picked and the reason (by the three criteria above), the shapes you dropped and the reasons, and the decisions that remain. Show the comparison of alternatives as a table.
