# Sequence Work into Verifiable Units

Apply when: multi-step work (sweeps, migrations, runs of similar edits), and deciding the order in which commits and PRs stack.

Order the work as small units that each end in a state you can check. Do not move to the next unit before the current one passes.

In a sweep, a migration, or a run of similar edits, one unit looks like this. A known-good state, one change, a run of the check, then on to the next. Run the check for every unit even when a tool does the edits.

Deliver in the order that proves the work. The failing test first, then the fix. The subtraction first, then the reshape. The baseline first, then the treatment. Each commit must be able to land on its own.
