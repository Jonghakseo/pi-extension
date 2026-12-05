# architect setup

The sketch and prototype levels need nothing installed. Only the arena level needs preparation.

## The arena level

| What it needs | Check |
| --- | --- |
| The `subagent` tool | Run `subagent agents` and see whether the `worker` and `reviewer` roles exist |
| A git repository (for code candidates) | See whether `git rev-parse --show-toplevel` prints a path |

Picky's Pickles have the `subagent` tool built in. In the Pi CLI, install it with the command below and add the default roles with `/subagents`.

```bash
pi install npm:@ryan_nookpi/pi-extension-subagent
```

Outside a git repository you cannot make a worktree. In that case, make a copy of the project in a temporary directory for each candidate.

## Good to have at the prototype level

To check a visual decision, it helps to have a skill that can capture and drive the screen. `chrome-cdp` and Picky's `picky-chrome` are such skills. Without one, tell the user the prototype's path and how to open it, so that they look at it themselves.
