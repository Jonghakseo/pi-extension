---
name: blast-radius
description: "Use when checking, before a change ships, that it does not break something outside the diff."
license: MIT (adapted from pstack by Lauren Tan, MIT; see LICENSE in the package root)
compatibility: No tool is required. `gh` helps for reading a PR, and a `subagent` tool helps for putting a wide change to several reviewers.
---

# blast-radius

Find what a change breaks somewhere else, before it ships. Use it for requests such as "the blast radius of this change" or "what could this break?", and when reviewing a diff that looks small but that you do not trust yet.

Listing the callers is not the body of this work. grep gives you that in a moment. What you have to find is the breakage grep does not show.

## Do not trust what you wrote

An impact analysis that sounds right is worthless. It reads as convincing whether or not it is true. So do not hand over the analysis alone. Find the one or two facts the whole thing rests on, and prove them by running code.

### How sure are you

For each fact the safety of the change rests on, go down the steps below as far as is cheap, and say where you stopped.

1. You said so. This alone is worth nothing.
2. You pointed at the line. A real `file:line`, or the library's own source.
3. You showed that the bad case cannot happen. You followed the failure step by step and it does not get there.
4. You ran it. A script or a test that calls the real code and fails loudly if you are wrong.
5. You reproduced it in the running app.

Step 4 is usually one small script that imports the same library the app uses and calls the very function you are worried about.

## Procedure

1. **Read the change.** Read the diff, the symbols it adds, changes, and deletes, and what it now does differently. Look as far as the part the diff does not spell out. If there is a PR, read the PR and its commits too.
2. **Find the one fact the safety rests on.** Most changes that look risky are safe because of one fact. Something like "this call only drops cache entries that are already dead and does nothing else". Find that fact. If it holds, most of the cases that looked risky clear at once. Spend the time here, not on making a long list of "maybes".
3. **Look where grep stops.**
   - Read the source of the library you call, and check its pinned version and any local patch.
   - Work out when things run. Microtasks, unmount and teardown, the execution order that differs between frameworks.
   - Follow what a symbol search misses. The JSON an API returns, a DB column, a wire format, another language reading the same bytes, a feature flag, code three hops down.
4. **Assess each risk honestly.** Rate how likely it is to actually happen and what it would cost if it did. Keep the risks you confirmed. Write down separately what you checked and found fine. Cite a real `file:line`. A search that finds nothing is an answer too. Do not make up a caller or an API.
5. **Prove that one fact.** Write a script or a test that runs the real code, run it, and paste what happened as it is.
6. **For a large or wide change, put the same question to several reviewers.** With a `subagent` tool, give `reviewer` and `challenger` the same question as isolated runs, which do not pass along the context of the main conversation, and merge the answers. Each reviewer catches different real bugs. Keep only the reviewers' risks that you confirmed yourself by the steps above. Without the tool, skip this step. [references/setup.md](references/setup.md) shows how to install the tool.

## What to hand back

- **What it does.** Write what changed. Include the part that is not obvious.
- **The one fact the safety rests on.** State the fact, say which step you reached, and show the proof. If you could not prove it, write "unproven".
- **Risks.** For each one, write how it breaks, the `file:line`, the likelihood and the severity, and how to check. Attach the proof to the ones that matter.
- **Cleared.** Write what you checked and why it is fine.
- **Before shipping.** Write the cheapest test or repro that catches the real bug. Include any script you wrote.

Write it briefly, cite real code, and remove private information before it goes anywhere public.
