# Fix Root Causes

Apply when: debugging.

Fix the place that is wrong, not the place where the symptom surfaced. The root cause is the first place the system did something it must not do, or the first place it failed to handle a state it should have handled.

- Reproduce first. Ask "why" until the answer is "a wrong decision in the code". When stuck, instrument and read the actual state.
- Ask whether the state that triggered the symptom is legitimate. If it is, handle that state where the code broke. If it should never exist, a check at that spot only hides the bug, so find what produced the state. Guards, retries, swallowed errors, clamped values, and discarded state are the usual ways to hide a bug.
- Fix the pattern, not the one instance. Find every place with the same fault.
- If finding the deciding fact took a deep dig, propose the cheap, always-on signal that would have shown that fact at first look.
