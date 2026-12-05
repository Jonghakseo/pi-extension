# Failing test first

For a bug that has a clear test path that is cheap to run, make the broken behavior executable before changing product code. The goal is a narrowly focused regression test that fails before the fix and passes after it.

Do not force a test when it would be impractical. If the available test would need broad harness setup, brittle mocks, slow end-to-end infrastructure, state that exists only in production, vague repro steps, or a large change to unrelated fixtures, add no new test and use the closest useful verification.

## Order

1. **Understand the bug.** Identify the intended behavior, the current behavior, the affected path, and the smallest observable repro.
2. **Choose the narrowest executable check.** Prefer the closest unit, component, integration, or regression test already used for that code path. If no practical test path is plainly visible, do not create one just to fill in the procedure.
3. **Write the failing test first.** Add the smallest, most narrowly focused test that would have caught the bug. The test encodes the intended behavior and does not copy the current implementation.
4. **Run the new test before fixing.** Confirm that it fails for the intended reason. If it passes, or fails for another reason, correct the test or the repro before touching the implementation.
5. **Fix the bug.** Make the smallest product-code change that satisfies the intended behavior while keeping the surrounding contracts.
6. **Run the regression test again.** Confirm that it now passes.

## When a failing test is impractical

Use the closest executable regression check instead. A narrowly targeted script, a manual repro command, browser automation, a snapshot comparison, a log assertion, or a narrowly focused integration check.

No new test is better than a bad test. A bad test is one that mostly tests mocks, bakes in details of the current implementation, depends on timing or unrelated global state, demands expensive infrastructure for a small fix, or would be deleted right after proving the fix.

## Guardrails

- Do not change a test to fit a wrong implementation.
- Do not weaken an existing assertion unless the expected behavior has really changed and the reason is clear.
- Keep the regression test focused on the bug. Do not churn fixtures broadly or grow unrelated coverage.
- If the bug is intermittent, make the test deterministic where possible, and write down which signal it is meant to pin.
- If the bug reveals a wider class of failures, land the focused regression path first, then consider coverage for sibling cases.

## Reply

Report the evidence, not only the outcome.

- The name of the test or executable check that failed before the fix, and the failure it produced.
- The test run that passed after the fix, and any nearby verification done with it.
- If you could not show the failure before the fix, the reason, and the closest regression check you used instead.
