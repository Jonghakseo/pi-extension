# Migrate Callers Then Delete Legacy APIs

Apply when: introducing a new internal API while old callers remain.

Do not leave a compatibility layer. Migrate the callers and delete the old API in one wave.

- Change tests to assert the new contract, and delete tests that only protected implementation details from before the refactor.

Apply it when the following hold.

- No external user depends on backward compatibility.
- The project can absorb a coordinated breaking change.
- The new API is part of a simplification or refactoring effort.
