# Boundary Discipline

Apply when: wiring validation, error handling, or framework adapters.

Validate, narrow types, and handle errors where data crosses a system boundary (CLI arguments, config files, external APIs, the network). Inside, trust the types. Do not validate again, and do not add redundant nil checks. Parse raw data into domain types at the boundary, and keep transport and framework types out of the public surface. Business logic lives in pure functions that do not depend on a framework. Keep the shell that calls them thin.

Two tests. Is this data crossing a boundary right now? If not, the validation is redundant. Can this be a pure function that the shell only calls? If so, extract it.
