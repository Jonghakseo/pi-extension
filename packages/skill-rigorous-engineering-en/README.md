# @ryan_nookpi/pi-skill-rigorous-engineering-en

![rigorous-engineering-en: Principles and playbooks for bug fixes, refactors, performance, design, and blast radius.](./cover.svg)

The English edition of six skills that make code work proceed by checking evidence. It holds one index of 24 principles and five procedures: bug fixes, refactoring, performance, design, and checking blast radius. They are the core of Lauren Tan's [pstack](https://github.com/cursor/plugins/tree/main/pstack), adjusted to Pi's tools.

## Install

```bash
pi install npm:@ryan_nookpi/pi-skill-rigorous-engineering-en
```

The six skills are installed together. You can turn off a skill you do not use, one at a time, with `pi config`. Picky's Hub turns the six skills on and off as one set. If a skill with the same name exists somewhere else, such as `~/.pi/agent/skills`, Pi uses only the one it finds first. Delete the old copy before installing.

## Language editions

This package is the English edition. The Korean edition is [`@ryan_nookpi/pi-skill-rigorous-engineering-ko`](../skill-rigorous-engineering-ko). The skill names are the same, so if you install both, Pi uses only the one it finds first. Install one.

The two editions must be isomorphic and must mean the same.

- The file layout is the same. A file in one edition exists in the other at the same path.
- Each file has the same structure. Headings, paragraphs, steps, list items, table rows and columns, code blocks, and links correspond one to one.
- Corresponding sentences mean the same. No rule, exception, or example exists in only one edition.
- Skill names, commands, file names, and role names are the same in both editions, character for character.

When you change one edition, make the same change in the other. If the structures drift apart, the repository test `tests/skill-rigorous-engineering.test.ts` fails. The test cannot check that the meaning is the same. When you make a change, read the two editions side by side and check.

The two editions are released together under the same version. If you raise the version of only one, the same test fails.

## Skills in the package

| Skill | When to use it | What it does |
| --- | --- | --- |
| `engineering-principles` | Code work larger than a one-line edit | Picks the principles that fit the situation from an index of 24, reads them, and applies them |
| `bug-fix` | A bug whose cause is unknown | Reproduces it directly, finds the cause by eliminating hypotheses, and verifies on the same surface |
| `refactor` | Changing structure while behavior stays | Pins the behavior contract first, removes what can go first, and proves the behavior is unchanged |
| `perf` | Fixing something slow or reporting a measurement | Vets the number with seven questions, and fixes with every change tied to a measurement |
| `architect` | Settling the shape before writing code | Sketches two shapes and picks one, and moves on to a prototype or a contest of several candidates when needed |
| `blast-radius` | Checking whether a change breaks something else | Finds the one fact the safety rests on and proves it by running code |

When a request matches a skill's description, the agent loads it on its own. To call one directly, write something like `/skill:bug-fix <request>`.

## What to prepare separately

Nothing is required. The following make it run better when they are present.

- The `subagent` tool: delegates tracing, implementation, and verification to subagents. The arena level of `architect` requires it. Picky's Pickles have it built in, and in the Pi CLI you install it with `pi install npm:@ryan_nookpi/pi-extension-subagent`.
- Skills that drive an app: `tmux-terminal`, `chrome-cdp`, and Picky's `picky-chrome` and `picky-device`. They are used to reproduce and verify a bug on the real screen.
- `git` and `gh`: used to read regression history and PR discussions.

Preparation and checks for each skill are in that skill's `references/setup.md`.

## Examples

```text
Sign-in sometimes drops the session. Find the cause and fix it
Keep this module's behavior as it is and tidy only its structure
The list screen is slow. Measure where the time goes and fix it
Check whether I can trust the benchmark number I just measured
Before building this feature, settle the types and module structure first
Make three designs for the payment module and compare them
See what this PR could break elsewhere
```

## What it does not do

- It does not push, open a PR, or merge on its own. The original's PR automation procedures were not brought over, and commits and PRs follow the project's rules.
- It does not choose models. The original sets a model for each role and splits candidates and judging across models from different companies. This package uses only the role names of `subagent`, so the candidates and the judge of an arena may be the same model.
- It is not all of pstack. `poteto-mode`, which sorts tasks, the writing skills, long unattended runs, generating verification skills, and the rest are not included.

## Source

The content of the skills comes from pstack, made by Lauren Tan ([@poteto](https://x.com/poteto)). This package brings part of it over as Pi skills, and has no connection with the original author.

- Original repository: <https://github.com/cursor/plugins/tree/main/pstack>
- Reference version: plugin 0.15.51, commit `a0ddd1a6e4d568ff68fd6a7c3612192808f19c8e`

| File in this package (under `skills/`) | Original file (under `pstack/skills/`) |
| --- | --- |
| `engineering-principles/SKILL.md` | The Principles section of `poteto-mode/SKILL.md` |
| `engineering-principles/references/<principle>.md` | The 24 `principle-<principle>/SKILL.md` files |
| `bug-fix/SKILL.md` | `poteto-mode/playbooks/bug-fix.md`, and part of the Subagents section of `poteto-mode/SKILL.md` |
| `bug-fix/references/tdd.md` | `tdd/SKILL.md` |
| `bug-fix/references/forensics.md` | `poteto-mode/playbooks/runtime-forensics.md`, `poteto-mode/playbooks/trace-forensics.md` |
| `refactor/SKILL.md` | `poteto-mode/playbooks/refactoring.md` |
| `perf/SKILL.md` | `poteto-mode/playbooks/perf-issue.md` |
| `perf/references/benchmark-checklist.md` | `benchmark-checklist/SKILL.md` |
| `perf/references/hillclimb.md` | `poteto-mode/playbooks/hillclimb.md` |
| `architect/SKILL.md` | `architect/SKILL.md` |
| `architect/references/prototype.md` | `poteto-mode/playbooks/prototype.md` |
| `architect/references/arena.md` | `arena/SKILL.md` |
| `blast-radius/SKILL.md` | `blast-radius/SKILL.md` |

It differs from the original as follows.

- The Korean edition is translated in full, and the English edition has its sentences rewritten to match the changes below.
- Cursor-only tools and model choices were removed. Subagents became roles of the `subagent` tool (`searcher`, `worker`, `verifier`, `reviewer`, `challenger`), and the path to take without the tool is written out.
- The "open a PR" step became "follow the project's rules, and do not push or open a PR unless asked".
- The principles are bundled as 24 reference files of one skill, not 24 skills. For a principle whose body in the original is only a line or two, the rule from its description field was moved into the body.
- Where a procedure pointed at a principle skill by name, the rule is written out as a sentence. The six skills work without one another.
- The arena gained the commands that make and remove a git worktree per candidate, because subagents of `subagent` run in the same working folder.
- Commands used on macOS (`sysctl -n hw.ncpu` and the like) were added.
- A refactoring that is large or spans several areas, which the original hands to its `figure-it-out` skill, became: write a plan, check it with the user once, and proceed.
- Some sentences that the original procedures do not have were added. Two debugging principles (Fix Root Causes, Attack the Premise) went into `bug-fix`, `architect`, which was only two or three sentences, gained its levels and a reply format, and the rule to check a subagent's report yourself and a setup document per skill were added.

When the original changes, compare the original files in the table above with the changes since the reference commit, apply them to both editions together, and update the reference version in this section.

## License

MIT. The original pstack is MIT too, and its copyright belongs to Lauren Tan. The original text is kept as it is in [LICENSE-pstack](LICENSE-pstack).
