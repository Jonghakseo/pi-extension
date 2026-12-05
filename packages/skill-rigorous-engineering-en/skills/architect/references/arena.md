# Arena

Have several candidates built for the same task at the same time, pick one as the base, then graft the best parts of the losing candidates onto the base.

It needs a `subagent` tool. Call `subagent help` first if the interface is unclear, and `subagent agents` if the roles are unclear. Without the tool, do not run an arena. Instead, raise the number of shapes to three in the sketch of the main `architect` text, compare them yourself, and tell the user that you did so.

When a to-do list tool (`todo_write` or similar) is available, write one line per phase before you start. Frame, fan out, cross-judge, pick a base, graft, verify.

## A. Frame

Every candidate receives the same prompt. The prompt is the contract.

1. Write down the artifact each candidate will produce.
2. Make the rubric. It is 3 to 6 concrete, gradeable criteria for what success looks like on this task. It is the tool you use when picking the base. Show the candidates only the task.
3. Decide the number of candidates and their role. The default is 3 `worker` runs, and you keep at least 2. If roles are configured to use different models, spread the candidates across different models. Each model catches different things. If there is only one model, run the same prompt several times. To see several design directions, add more candidates.
4. Give each candidate its own output location. Subagents all run in the same working folder, so make a separate git worktree for each code candidate. For an artifact that is not code, give each candidate a directory.

   ```bash
   git worktree add --detach /tmp/arena-<slug>/candidate-1 HEAD   # a code candidate
   mkdir -p /tmp/arena-<slug>/candidate-1                          # an artifact that is not code
   ```

   If the candidates must start on top of uncommitted changes, apply those changes to each worktree first.

## B. Fan out

Launch all candidates at once in one call. Use isolated runs, which do not pass along the context of the main conversation.

```text
subagent batch --isolated --agent worker --task "Read <task file> and follow it. Work only inside /tmp/arena-<slug>/candidate-1." --agent worker --task "Read <task file> and follow it. Work only inside /tmp/arena-<slug>/candidate-2." ...
```

- Write the task, the paths of the shared grounding material, and the required deliverable in one file, and give every candidate the same file. Only the output path differs between candidates.
- Write in the task file that each candidate must deliver, along with the result, a short rationale naming the alternatives it considered and what it rejected.
- Do not tell them that other candidates exist or that there is a rubric.

Do not probe for status right after launching. A notice arrives when they finish. If one candidate produces no result, proceed with the remaining candidates and record the dropout.

## C. Cross-judge

When every candidate has finished, launch one read-only judge as an isolated run. The default role is `reviewer`. If there is another read-only role that uses a different model from the main conversation, use that role. If there is none, run it on the same model, and state in the result that its independence is weak. If the judge produces no result, proceed without judging and state that in the result.

Give the judge only the rubric and the paths of the candidates. Do not tell it which role or model made each one. The judge scores the candidates on each criterion of the rubric and recommends a base. While the judge runs, you do D.

## D. Pick a base

Read every candidate from start to finish before picking. Score them criterion by criterion on the rubric, not by overall impression, and compare with the judge's result when there is one. If the bases agree, the pick is confirmed. If they differ, one of you is biased or the rubric was ambiguous. Read both rationales before deciding.

Pick the base that a future maintainer can extend most easily without breaking invariants. When two look alike, pick the one with the cleaner boundary or the smaller API.

## E. Graft

Go through each losing candidate once more for what is worth moving into the base. It is usually one or two things per candidate, not most of it. Fold each one in by hand so that the result stays coherent under one mental model. Do not paste mechanically.

If the candidates converge on one shape, that is strong agreement. Note it and ship the agreed shape. There is nothing to graft. If the candidates diverge widely, the task was under-specified in A. Do not average them. Frame it again and run it again.

## F. Verify

Verify the combined artifact against the real thing, exactly like any other output. If verification turns up a problem the arena missed, it is one of two cases. If A was wrong, frame it again and run it again. If a candidate caught it and you missed it while grafting, go back to E. Do not cover it up.

When you are done, clean up the worktrees and temporary directories you made. Do not touch what you did not make.

```bash
git worktree remove /tmp/arena-<slug>/candidate-1
```

## Output

Deliver one combined artifact and a short synthesis note. In the note, write the base and the reason, the judge's verdict (or the fact that you skipped judging), the source candidate of each graft, what you rejected and the reasons, whether the candidates converged and which dropped out, and the verification result.
