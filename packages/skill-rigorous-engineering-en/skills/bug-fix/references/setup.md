# bug-fix setup

Nothing has to be installed. The following make the procedure run better when they are present.

| Good to have | Used for | Without it |
| --- | --- | --- |
| The `subagent` tool | Delegating tracing, implementation, and verification | Do every step yourself |
| A terminal-driving skill (`tmux-terminal`) | Reproducing in a TUI or a REPL | Go as far as non-interactive commands can reproduce |
| A browser-driving skill (`chrome-cdp`, Picky's `picky-chrome`) | Reproducing in a web UI | State why the target is out of reach and ask the user to reproduce |
| `gh` | Reading PR discussions | Proceed with the git record alone |
| A git repository | Reading regression history | Form hypotheses from tracing the code and from instrumentation alone |

## The subagent tool

Picky's Pickles have it built in. In the Pi CLI, install it with the command below and add the default roles with `/subagents`.

```bash
pi install npm:@ryan_nookpi/pi-extension-subagent
```

## Check

In a session that has the `subagent` tool, run `subagent agents` and see whether the `searcher`, `worker`, and `verifier` roles exist. For a role that is missing, use the closest role in the list.
