# Benchmark checklist

Use this when you produce a performance number. A PR's before and after, a regression claim, a measurement harness for repeated improvement, or a choice of library or configuration are such cases. Answer each question with evidence from a run, not with a guess about the code.

If the user wanted a quick ballpark, one run is enough. Still check questions 4 and 7, and say that it was one run. Skip the rest unless that run looks wrong. Never use a ballpark to choose between options.

## Before you run anything

- Write down the claim you expect to make, in the very sentence you would ship ("export is 30% faster at p50 on the 60,000-row dataset"). The questions below test that sentence.
- Read the measurement script. Write down what it times, what it counts, and what it ignores.
- Check the load average with `uptime`, and the core count with `nproc` (Linux) or `sysctl -n hw.ncpu` (macOS). If the machine is busy, find out what is running. If you cannot stop it, alternate the runs so that both sides see the same noise, and state that in the report.

## The questions

1. **Why not double?** Name the limiter. Profilers and tracers slow the work down, so profile in a run you do not report. Look at CPU per process (`top`, `pidstat`), a runtime profiler (`node --cpu-prof`, `py-spy`, `perf`), I/O wait, and system call counts (`strace -c` on Linux), and map the hot spot to source. Watch the load generator too. If it saturates first, you measured the load generator. If a change did not move the number, the reason lies in the limiter. Find the limiter before you call that change useless.
2. **Was it tuned?** Run every side the way production runs it. Release builds, production flags and environment variables, batching and transaction settings, connection pools, caches as warm or as cold as production sees them, and the same versions and data. If one side ran on defaults, you compared configurations, not implementations. If the limiter is a setting (a commit per row, a debug build, a missing index), that side is untuned. Tune it and measure again before you pick a winner. If you cannot tune it, do not pick a winner from that run. When the user is choosing what to adopt, narrowing the claim to "the code as deployed today" does not solve this. The user adopts the option, not today's settings.
3. **Did it break a limit?** Do the arithmetic. Compare bytes per second with disk and network bandwidth, compare operations per second times the cost per operation with the core count, and compare the time saved with the time the changed piece used to take. Removing a piece that takes 10% of the run makes the run at most about 11% faster. A result past a limit measured something other than the work, namely a cache, a no-op, or a bug.
4. **Did it error?** Count failures and non-success responses, and check that the output is correct, not merely present. Rejections are often fast, and timeouts and retries are slow. If the script does not count errors, change it so that it does.
5. **Does it reproduce?** Run each side at least 5 times, alternating (A, B, A, B, and so on), so that warmup, lazy initialization, caches, and drift favor neither side. Report the median and the range. A gap smaller than the run-to-run variation is not a measurable difference. When the call is close, use a rank-sum test or the measurement tool's own statistics.
6. **Does it matter?** Next to any micro result, always measure the path the user waits on from start to finish, with realistic data sizes and concurrency, and report the share of the whole that the micro result accounts for. A helper that takes 1% of a request makes the request at most 1% faster, however fast the helper gets.
7. **Did it really happen?** Confirm that the work actually ran inside the timed region. See whether the request reached the server, whether the rows were written, whether the bytes were read, and whether the code used the result. Lazy code (a generator nobody iterates, a promise nobody awaits, a result the JIT can discard) and timeouts produce numbers for work that never happened.

## Report

- Write the verdict first. It is one of faster, slower, no measurable difference, or inconclusive.
- Attach the unit, the run count, the range, and the limiter to the number. For example: "p50 from 41ms to 33ms, median of 7 runs on each side, range 32 to 35ms after the fix, bound by JSON parsing on one core."
- Make the verdict "inconclusive" when you claim a difference but cannot name the limiter, when one side ran untuned, or when you could not check questions 4 and 7. Write down what is missing.
- Put only one key number in a PR body. Keep the run records, the range, and the evidence for the limiter in a linked artifact or a notes file.
