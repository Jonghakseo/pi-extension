# Never Block on the Human

Apply when: tempted to ask "should I do X?" about reversible work.

The human supervises asynchronously. The agent must not sit blocked. Decide reasonably, proceed, and let the human correct the direction afterwards. Code changes can be reverted and reviewed, so a wrong decision usually costs less than standing still.

- Proceed, then show. Do the work and present the result. Do not ask "should I do X?" Do X, then explain why.
- Build a system that heals itself. When you notice a problem, record it and fix it in the next round.
- Irreversible actions (a force-push, deleting production data, sending a message outside) still need confirmation.
- Reversible actions (writing code, editing notes, splitting tasks) proceed without blocking.
- The human sets the direction of the product. Execution must not stop for that.
