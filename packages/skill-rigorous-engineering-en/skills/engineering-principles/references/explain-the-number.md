# Explain the Number

Apply when: before you measure, and before you trust, report, or act on a number you measured (a speedup, a regression, a throughput, a latency, an eval result).

Find what limits the number, and rule out that it measured something other than the work you had in mind.

- **Write the decision before you run.** Fix the result that would change that decision, and the noise floor. Stop when the run-to-run spread is larger than the effect.
- **Ask "why not double?"** Name the resource or code path that bounds the result, from a profile or counters taken during a run. A guess from reading the code is not a limiter.
- **List what else the number could be measuring** (errors, skipped or cached work, code that never ran, a side that was not tuned, noise, a piece too small to matter). Rule out each one with evidence.
- **Keep the run count, the spread, and the limiter with the number.**

For a performance number, follow the benchmark checklist of the `perf` skill. For an eval result, ask whether every run actually did the task, whether the gap holds across trials and models, and whether the scenario matters.
