# engineering-principles setup

Nothing needs installing. Reading the index and the principle files is all there is.

## Check

The skill is ready when `references/` in this skill directory holds the 24 principle files.

```bash
ls "<this skill directory>/references" | grep -vc '^setup\.md$'   # 24
```

## Skills installed with it

`bug-fix`, `refactor`, `perf`, `architect`, and `blast-radius` in the same package are procedures for kinds of work. Each of them works with this skill turned off.
