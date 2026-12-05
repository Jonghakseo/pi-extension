# Laziness Protocol

Apply when: refactoring, sizing a diff, or tempted to add an abstraction, a layer, or a path that threads a signal through several layers.

Bias toward deletion and make the smallest change that solves the problem.

- **Consolidate decisions.** Do not repeat the same choice in several places. Put it behind one source of truth and pass only the result along as a simple flag.
- **Minimize the diff.** Make the smallest change that solves the problem. Fewer lines beat "elegant" boilerplate.
