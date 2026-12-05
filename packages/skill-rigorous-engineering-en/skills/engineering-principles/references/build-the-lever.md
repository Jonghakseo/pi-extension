# Build the Lever

Apply when: any non-trivial work. Not only bulk work, but edits, migrations, analyses, and checks too.

When the work is not trivial, do not do it by hand. Build the tool that does it. A codemod, a script, a generator, or a check you can rerun. The tool is the artifact a reviewer can rerun. The bar is whether the work is trivial, not whether it repeats. Skip the tool only for a couple of obvious edits.

- Do the first unit by hand, then build the tool, and prove the tool by rerunning it on that unit. Make it safe to rerun.
- A deterministic tool beats fanning the work out to several agents. When you do fan out, write the recipe, the verification contract, and the lines not to cross as one skill, so that the delegates read it and cannot edit it.
- Applying this principle leaves a file. If the diff has no script, codemod, generator, or delegate skill, you did not apply it. Commit the file when the work outlives the session.
- Build the smallest script that does or proves the job. Do not build a framework.
