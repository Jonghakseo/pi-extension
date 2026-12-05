# Make Operations Idempotent

Apply when: designing commands, lifecycle steps, or processing loops that run amid crashes, restarts, and retries.

Design every operation that changes state to converge to the correct state however many times it runs and wherever the previous run stopped.

Derive each step from the state that exists now, not from what the previous run meant to do. Read the current state, compare it to the goal, and apply only the difference.

Whatever a run leaves behind (a lock, a temporary file, a half-written record, a claimed job) must be recognizable as stale by the next run. The evidence for that judgment must hold wherever the previous run stopped. Write a file to a temporary path, then rename it into place.

The test: what happens if this runs twice? What if the previous run died at every possible point? If the answer depends on what was left behind, add a reconciliation step.
