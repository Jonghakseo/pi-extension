# refactor setup

Nothing has to be installed. You only need to be able to run the project's tests.

## Check

Before touching structure, run the project's test command and see whether it passes now. A behavior contract cannot be pinned while the tests do not pass. If some tests already fail, tell the user, and use the rest of the tests as the baseline.

## Good to have

| Good to have | Used for | Without it |
| --- | --- | --- |
| The `subagent` tool | Delegating mechanical edits and the equivalence check | Do every step yourself |
| The `architect` skill (same package) | Settling a target shape that crosses a function boundary | Write the shape down yourself in step 3 of the procedure |

Picky's Pickles have the `subagent` tool built in. In the Pi CLI, install it with `pi install npm:@ryan_nookpi/pi-extension-subagent` and add the default roles with `/subagents`.
