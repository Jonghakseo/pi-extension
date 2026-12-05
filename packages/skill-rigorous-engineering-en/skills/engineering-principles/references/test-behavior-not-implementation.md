# Test Behavior, Not Implementation

Apply when: writing a test, changing one, or deciding whether to keep one.

A test is a claim about what the code's users can observe through its interface. That means return values, errors, state they can read back, and effects on outside systems. Private helpers, internal call order, and intermediate data are implementation.

Hold each test against two imagined edits.

- **Break the behavior** (a wrong value, an effect that is skipped or happens twice). If the test still passes, it proves nothing. The usual causes are a loose assertion, an expected value computed by the code under test, and an assertion on data the test built itself.
- **Change the internals** and keep every observable result as it was. If the test fails, it is tied to the implementation.

Keep a test that catches the first edit and survives the second. Rewrite or delete the rest. Drive the code through its public interface with a concrete input, and derive the expected value from the requirement. What an external service receives is behavior. A call to an internal helper is not. Pair a "this never happens" test with a case where it does happen. For errors, assert the error type that callers branch on, not the message.
