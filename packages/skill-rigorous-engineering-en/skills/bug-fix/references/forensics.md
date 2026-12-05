# Diagnosis only

For symptoms whose cause must be found before any fix. The deliverable is a diagnosis with its evidence attached. Do not fix unless asked. Once the cause is known, hand off to the main `bug-fix` procedure or to the `perf` skill.

| Situation | Section to follow |
| --- | --- |
| A symptom in a live process (a leak, CPU spinning with no input, a visual glitch) | Live diagnosis |
| A capture that already exists (cpuprofile, trace, spindump, heap snapshot) | Capture diagnosis |

Parse large artifacts outside the main conversation. With a `subagent` tool, hand them to a subagent. Without it, keep them in a file and read only the part you need. Keep only the reduced result in the main conversation.

## Live diagnosis

Instrument the live process. Do not build a theory from reading source alone.

1. Capture the real signal on the surface where the symptom appears. A CPU profile for a process that keeps spinning, a heap snapshot for a leak, a browser (CDP) trace for a visual glitch. It must be a real artifact, not a guess.
2. Reduce the artifact to the decisive evidence. The function on the hottest path, the retainer chain from the leaking object to a GC root, the loop that runs with no input.
3. Prove the mechanism before you believe it. Inject instrumentation into the running process (CDP eval, for example), or patch the running code without restarting it, to confirm the hypothesis cheaply.
4. Map the finding to source. The file, the symbol, and the line that allocates or schedules.

Reply: the signal you captured, the reduced finding, how you proved the mechanism, the source location, and the artifact paths.

## Capture diagnosis

A capture is fixed data. Read it and do not run it again. Keep the tooling generic. A DevTools or trace parser for a cpuprofile and `.json.gz`, a text editor for a spindump, the heap tooling you already use for a heap snapshot.

1. Identify the format and open it with the right tool.
2. Turn the raw artifact into a form you can query. Load the trace or heap snapshot into sqlite. One sample, frame, or node is one row. Build the queryable form before you read.
3. Narrow to the cause. Query for the frames that hold the most time and follow the call tree to the hot path. For a leak, follow the retainer chain from the leaking object to a GC root. For a spindump, find the thread that is on CPU or blocked, and its wait reason.
4. Attribute it to source. Map the hot frame to a file, symbol, and line with the artifact's own symbols. A frame that does not map to source is not a diagnosis yet. Resolve the symbols, or say plainly that the artifact carries none.
5. If a paired capture exists, compare the before and after artifacts to confirm. If not, mark the finding as the strongest hypothesis the artifact supports, not as a confirmed cause.

Reply: the artifact and its format, the reduced finding, the source location, the artifact paths, and whether a paired capture confirmed it.
