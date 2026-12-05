# Raising one metric, attempt by attempt

Use this for steady, repeated improvement of one measurable thing toward a target. A single fix is "Fixing a slow spot" in the main `perf` text, or a bug fix. This is a loop.

You are responsible for the metric and for the integrity of the experiment. You may delegate the attempts, but you supervise and review yourself.

Core discipline: one change, one measurement, keep or revert. Do not stack changes you have not tested. Do not claim a win from reading the code alone.

## Procedure

1. **Understand the workload and the architecture before choosing the metric.** Trace the target, write down the dimensions of realistic load that can move the result (data size, history, state, concurrency), and pick a case that reproduces the user's complaint. If no case reproduces it, fix the repro before any hillclimbing. Then fix one metric, the direction that counts as better, and a stop condition you can check. The stop condition pairs a target with a minimum number of attempts, so that a lucky early result cannot end the run. "At least 50% better than the baseline, and at least 10 iterations" has that shape. If the user gave numbers, use them. Otherwise settle them with the user.
2. **Build the measurement harness, prove its sensitivity, then freeze it.** Run contrasting realistic loads and confirm that the target case reproduces the symptom and that easier cases separate as expected. If the harness cannot tell them apart, fix the load or the metric. Before freezing it, vet the harness with [benchmark-checklist.md](benchmark-checklist.md), and make it print an error count and a count of the work done. Once it is frozen, one repeatable command must emit the metric, with enough samples to clear the noise (the median of N runs, not one run). Before making any change, record the baseline metric and a passing run of the regression gate (the tests that must keep passing).
3. **Open the decision log.** Write one line per attempt in `decisions.tsv`. The columns are id, hypothesis, change, before, after, difference, tests, verdict (kept or reverted), and note. Read it before every attempt. Do not put it in the repository (gitignore it).
4. **Ground each hypothesis in the architecture you learned in step 1.** Name a specific mechanism, not "let's memoize something". For example: "X blocks first paint, so move it off the boot path to later." For a performance metric, order the hypotheses by the "cheapest first" order in step 2 of the main `perf` text. Borrow only the order, and do not borrow that step's "stop when the target is met".
5. **Loop. One hypothesis at a time.**
   - With a `subagent` tool, hand the change to a `worker` with a narrow scope, and supervise and review the diff instead of editing it yourself. This saves the context of the main conversation over a long loop. Without the tool, make the change yourself with a narrow scope. When several independent hypotheses are live, hand them out in parallel, each in its own git worktree.
   - Measure before and after with the frozen harness, and run the regression gate. Check questions 4 and 7 of the benchmark checklist every time, from the error count and the work count the harness prints.
   - Accept the change only when the metric moves beyond the noise in the direction fixed in step 1 and the gate passes. Otherwise revert the whole change. Do not keep a tweak that "might help".
   - One commit per accepted fix. Stage only the files you changed (`git add <files>`, never `-A`). Leave one line in the log either way, kept or reverted.

   One iteration ends in a check before the next iteration begins.
6. **Push past the first plateau.** When you stall or rejections come one after another, then before concluding that the hill is climbed, change the category of hypothesis, combine the near misses, read the source again, or try something bolder. Correctness and simplicity come before the number. Revert an improvement that breaks behavior, and keep a simplification that holds the number.
7. **Stop when the stop condition is met, or when the remaining ideas are too slight to be worth their cost.** Do not loosen the condition in order to meet it. While the condition is unmet, do not quit as long as cheap hypotheses remain untried. If you are stuck, say so instead of spinning.
8. **Stack the accepted commits in the order they landed.** Follow the project's rules for commits, branches, and PRs, and do not push or open a PR unless the user asked.

## Reply

Give the metric and the target, the baseline to the final value with the percent difference, the iteration count (kept and reverted separately), one line for each accepted fix, the path of `decisions.tsv`, and the best idea you would try next if you pushed further.
