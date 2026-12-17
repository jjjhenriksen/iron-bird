# Protected reviewer minimum

Run `z3 formal/minimum.smt2` with Z3 4.15.3. Expect unsat, unsat, sat.
For any two nonnegative integers, taking their maximum cannot weaken
either requirement. For requests at least as high as the floor, this
maximum equals the request. Last-writer replacement instead lets a
request of three lower a protected four to three.

At b9ef738 packages/checkride/index.mjs:191–196 createProjectCheckride
rejects a decrease rather than silently clamping it. The second query
connects accepted requests to the maximum rule. packages/checkride/policy.mjs
admit additionally requires a safe integer of at least two, required
specialists and enough unique reviewer IDs.

Run `node --test packages/checkride/roster.test.mjs`. A four-seat board
raises its minimum from three to four, reopens from serialized state and
rejects a reduction even with all four reviewers still present. Assume
a trusted current roster; this arithmetic model proves neither authenticity
nor rollback protection nor full JavaScript equivalence.
