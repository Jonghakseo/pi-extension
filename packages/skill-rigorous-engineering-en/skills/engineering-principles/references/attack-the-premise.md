# Attack the Premise

Apply when: two or more fixes that share one premise have failed the same gate (a test, a repro, a check).

Suspect the premise, not the fixes.

- Write the premise down. It is the one sentence every failed fix assumed.
- Test the premise before the next fix. Find an observation that would come out differently if the premise were false, and actually make it. Look at how the failures are distributed, not only at how large they are.
- If the evidence contradicts the premise, look for what the failures share that the premise did not predict. If one part always lands on the losing side, do not add a mechanism that cleans up after it. Change what puts it there.

Do not start the next fix before the premise is written down and tested.
