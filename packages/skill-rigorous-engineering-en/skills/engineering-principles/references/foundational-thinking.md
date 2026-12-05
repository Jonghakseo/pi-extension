# Foundational Thinking

Apply when: before writing logic. Choosing core types and data structures, ordering scaffold work and feature work, asking what concurrent actors share.

Get the shape of the data right before writing logic. Define core types early, trace every access pattern, and choose structures that match the most-travelled paths. When the data structures are right, the code that follows becomes obvious. Remove duplication in the structure, not in every line.

Before sharing state between actors, ask what happens if another actor changes that state at the same time. If the answer is not "nothing", isolate.

Lay the scaffold first. Whatever helps every later phase (CI, tests, shared types) goes first, after dead code is removed. Keep commits small and single-purpose.
