# Type System Discipline

Apply when: designing types, reviewing a function signature, or writing code in a statically typed language.

Make the compiler reject impossible states, mixed-up primitives, and unhandled cases. Make illegal states unrepresentable, and handle every case of a union.

- **Brand primitives that carry meaning.** If two arguments share a primitive type but mean different things, give each its own type. Validate once, at creation.
- **External data has no type until it is parsed.** JSON, RPC payloads, CLI arguments, config, environment variables, and database rows become a typed model by passing through a parse function at the boundary.
- **Derive types from the authoritative schema.** When a schema file owns a shape, do not build the same shape separately by hand. Derive the type from the schema.
