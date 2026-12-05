# Model the Domain

Apply when: writing stateful logic, or when code branches a lot or repeats a shape assumption across files.

Encode the domain in a data structure instead of scattering it across conditionals. The right structure makes invalid states unrepresentable and deletes branches.

Use a state machine instead of scattered booleans or phase checks, a typed model instead of loose parameters, a map, a registry, or a discriminated union instead of branching spread across files, a reducer instead of ad hoc mutations, and an index, a queue, or a normalized collection where the access pattern calls for one.

Do not force it. Keep plain code when the shape is clear, sits in one place, and is unlikely to grow. Distrust an abstraction that adds indirection without removing branches or invalid states.

The sign that you skipped this principle: a feature adds one more branch to an if/else chain. Or a second boolean appears that must always match the first.
