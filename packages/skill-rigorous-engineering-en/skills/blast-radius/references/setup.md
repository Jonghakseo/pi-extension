# blast-radius setup

Nothing has to be installed. You only need to be able to run the target project's code. Run the script that proves the fact the safety rests on with the runtime and the dependencies the project uses.

## Check

See whether the project's dependencies are installed. The proof script must load the same version of the library the app actually uses. A proof run on a different version is not a proof.

## Good to have

| Good to have | Used for | Without it |
| --- | --- | --- |
| `gh` | Reading the PR description, commits, and review discussion | Read only the local git record and the diff |
| The `subagent` tool | Putting a wide change to several reviewers | Skip that step |

Picky's Pickles have the `subagent` tool built in. In the Pi CLI, install it with `pi install npm:@ryan_nookpi/pi-extension-subagent` and add the default roles with `/subagents`.
