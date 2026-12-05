---
name: engineering-principles
description: "Use when code work larger than a one-line edit (design, implementation, refactoring, debugging, review) needs engineering principles to judge by."
license: MIT (adapted from pstack by Lauren Tan, MIT; see LICENSE in the package root)
---

# engineering-principles

An index of 24 principles for writing less code, verifying against the real thing, and removing problems with structure. Each principle is one file under `references/`.

## How to use it

1. At the start of a task, pick the principles that apply to the situation from the index below. The "Apply when" column is the test.
2. Read the file of each principle you apply to the end. Do not apply a principle from its one line in the index.
3. In your reply, name each principle that shaped a decision, together with the choice it changed. Cite only principles whose file you read this session.

When the user's instructions or the project's rules (`AGENTS.md` and the like) conflict with a principle, follow the user's instructions and the project's rules. Do not use this skill for a one-line edit or a simple question.

Nothing needs installing. [references/setup.md](references/setup.md) shows how to check that every principle file is present.

## Index

### Core

| Principle | Apply when | Rule |
| --- | --- | --- |
| [Laziness Protocol](references/laziness-protocol.md) | Refactoring, sizing a diff, or tempted to add abstractions or layers | Bias toward deletion and make the smallest change that solves the problem. |
| [Foundational Thinking](references/foundational-thinking.md) | Before writing logic | Settle the core types and data structures, the order of scaffold and feature work, and what concurrent actors share. |
| [Redesign from First Principles](references/redesign-from-first-principles.md) | Integrating a new requirement into an existing design | Redesign as if the requirement had been a foundational assumption from day one. |
| [Attack the Premise](references/attack-the-premise.md) | Two or more fixes that share one premise have failed the same check | Before writing another fix that assumes the premise, write the premise down and test it directly. |
| [Subtract Before You Add](references/subtract-before-you-add.md) | Sequencing an addition, refactor, or rewrite | Remove dead weight first, then build on the simpler base. |
| [Minimize Reader Load](references/minimize-reader-load.md) | Reviewing or shaping code that is hard to trace | Count layers and hidden state, collapse one-caller wrappers, and shrink the scope of mutable state. |
| [Outcome-Oriented Execution](references/outcome-oriented-execution.md) | Planned rewrites and migrations with explicit phase boundaries | Converge on the target architecture. Do not preserve throwaway compatibility states. |
| [Experience First](references/experience-first.md) | Product, UX, or feature-scope tradeoffs | Choose user delight over implementation convenience. |
| [Exhaust the Design Space](references/exhaust-the-design-space.md) | A new interaction or architectural decision with no precedent | Build 2-3 competing prototypes and compare them before committing. |
| [Build the Lever](references/build-the-lever.md) | Any non-trivial work | Do not do it by hand. Build the tool that does or proves it (codemod, script, generator). |

### Architecture

| Principle | Apply when | Rule |
| --- | --- | --- |
| [Model the Domain](references/model-the-domain.md) | Writing stateful logic, or code that branches a lot or repeats a shape assumption across files | Encode the domain in a structure (state machine, typed model, table or registry, reducer), not in scattered conditionals. |
| [Boundary Discipline](references/boundary-discipline.md) | Wiring validation, error handling, or framework adapters | Put guards at system boundaries, trust internal types, and keep business logic pure. |
| [Type System Discipline](references/type-system-discipline.md) | Designing types or a signature in a statically typed language | Make illegal states unrepresentable, brand primitives, and parse external data at boundaries. |
| [Make Operations Idempotent](references/make-operations-idempotent.md) | Designing commands, lifecycle steps, or loops that run amid crashes and retries | Converge to the same end state however many times it runs. |
| [Migrate Callers Then Delete Legacy APIs](references/migrate-callers-then-delete-legacy-apis.md) | Introducing a new internal API while old callers remain | Migrate and delete in one wave. |
| [Separate Before Serializing Shared State](references/separate-before-serializing-shared-state.md) | Concurrent actors might write the same file, branch, key, or object | Eliminate the sharing itself first. |

### Verification

| Principle | Apply when | Rule |
| --- | --- | --- |
| [Prove It Works](references/prove-it-works.md) | After a task, before saying it is done | Verify against the real artifact, not a proxy or "it compiles". |
| [Fix Root Causes](references/fix-root-causes.md) | Debugging | Trace the symptom back to the first place the system went wrong and fix it there. A guard is a fix only when the state it handles is legitimate. |
| [Sequence Work into Verifiable Units](references/sequence-verifiable-units.md) | Multi-step work, and the order in which commits and PRs stack | Break the work into small units that each end in a check, and verify one before going to the next. |
| [Test Behavior, Not Implementation](references/test-behavior-not-implementation.md) | Writing a test, changing one, or deciding whether to keep one | Assert what the code's users can observe. |
| [Explain the Number](references/explain-the-number.md) | Before you measure, and before you trust, report, or act on a number you measured | Find what limits the number, and rule out that it measured something else. |

### Delegation

| Principle | Apply when | Rule |
| --- | --- | --- |
| [Guard the Context Window](references/guard-the-context-window.md) | Context fills up with large outputs, long files, repeated reads, or plans that fan out | Send bulk work to subagents and keep only summaries in the main conversation. |
| [Never Block on the Human](references/never-block-on-the-human.md) | Tempted to ask "should I do X?" about reversible work | Proceed, show the result, and let the human correct it afterwards. |

### Meta

| Principle | Apply when | Rule |
| --- | --- | --- |
| [Encode Lessons in Structure](references/encode-lessons-in-structure.md) | You are writing the same instruction a second time | Do not write more text. Make it a lint, metadata flag, runtime check, or script. |

## Skills that go with it

`bug-fix`, `refactor`, `perf`, `architect`, and `blast-radius` in the same package are procedures for kinds of work. When one of them fits the task at hand, follow its procedure, and look at this index when a judgment call comes up inside the procedure.
