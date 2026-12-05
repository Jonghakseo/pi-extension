# Separate Before Serializing Shared State

Apply when: concurrent actors might write to the same file, branch, key, or state object.

First ask whether they really need one shared object, or whether each is publishing independent facts. The default is to give each actor its own file, key, branch, or state directory, and to merge only where the state is read. Two workers each writing their own field into one `state.json` is still shared mutation.

Serialize access structurally (a lockfile, a single writer, sequential phases, compare-and-swap) only when sharing one write target is a real invariant. Instructions are not concurrency control. When "we need a lock" comes up, doubt that first, and check whether the state can be separated.
