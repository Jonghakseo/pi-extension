# Minimize Reader Load

Apply when: reviewing or shaping code that is hard to trace.

Reader load is the work a reader must do to understand code. It has two independent axes. The layers to trace between the question and the answer, and the hidden or mutable state to hold in their head. Guard both.

- Collapse layers that only forward. Inline wrappers with one caller, adapters with no second implementation, and methods that only pass through.
- Shrink the scope of state. Prefer returns over mutations, locals over fields, fields over module state, and module state over globals. Derive instead of syncing.
- Name an invariant once, at the boundary. Do not repeat it in every consumer.

The test: can a new reader answer "where does X come from?" and "what can change X?" within 30 seconds? If not, cut layers or cut state.
