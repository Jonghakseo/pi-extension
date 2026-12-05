# perf setup

Nothing has to be installed. For measuring, use the tools of the runtime the target project uses.

## Check the machine

Before measuring, see whether the machine is busy.

```bash
uptime                # load average
nproc                 # core count (Linux)
sysctl -n hw.ncpu     # core count (macOS)
```

## Common measurement tools

Use what is installed. Do not skip measuring because a tool is missing. Look first for what ships with the runtime.

| What to look at | Tools |
| --- | --- |
| CPU per process | `top`, `pidstat` (Linux) |
| Runtime profile | `node --cpu-prof`, `py-spy`, `perf` (Linux), `sample` (macOS) |
| System call counts | `strace -c` (Linux), `dtruss` (macOS, needs privileges) |
| Querying artifacts | `sqlite3` |

## Good to have

| Good to have | Used for | Without it |
| --- | --- | --- |
| The `subagent` tool | Delegating the implementation and the parsing of large artifacts | Do them yourself, and keep large artifacts in a file and read only the part you need |
| A skill that drives a UI (`chrome-cdp`, Picky's `picky-chrome`) | Measuring on screen the path the user waits on | Measure only as far as a script can, and state that limit in the report |

Picky's Pickles have the `subagent` tool built in. In the Pi CLI, install it with `pi install npm:@ryan_nookpi/pi-extension-subagent` and add the default roles with `/subagents`.
