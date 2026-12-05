# Subtract Before You Add

Apply when: sequencing an addition, refactor, or rewrite.

When changing a system, remove complexity first, then build. The default is subtraction. Delete dead code, redundant validators, and references that are only a stub first, then build on the simpler base.

Make simplification a continual investment. Keep the visible surface the same or smaller, and leave the design slightly simpler and more capable than you found it.

- Put removal before construction.
- Cut before you polish. Get to the minimum before investing in quality.
- Design for usage you have observed, not for edge cases you imagine.
- Add no speculative validator, parser, or guard that the spec does not demand.
- Simplify prompts too. Remove redundant instructions and excessive templates.
- Delete a reference that has no new content rather than leaving it as a stub.
