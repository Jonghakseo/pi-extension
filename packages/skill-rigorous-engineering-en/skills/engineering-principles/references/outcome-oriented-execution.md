# Outcome-Oriented Execution

Apply when: planned rewrites and migrations with explicit phase boundaries.

Optimize for the intended, verifiable end state rather than for keeping intermediate states smooth.

Why: keeping every intermediate step fully stable often creates temporary compatibility code, and that code becomes long-lived debt. Converge on the target architecture, and prove correctness at the verification boundaries you set in advance.

Core rule:

- Put the integrity of the end state ahead of stability during the transition.
- Breakage along the way is acceptable when it is planned, scoped, and reversible.

Guardrails:

- Use this for planned rewrites and migrations with explicit phase boundaries.
- Declare in advance where temporary breakage is acceptable.
- While migrating, keep high-signal checks on the areas you are touching.
- Require full static and runtime verification when the plan completes.
