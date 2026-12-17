# Why the tied models disagree

Run `node --test intelligence/paired-disagreement.test.mjs` on Node 24.
In the synthetic fixture both models score 2/3. Only A caught the load
case, only B caught cure, and both caught span. Inspect the load regression
before relying on B; the tie does not establish interchangeability.

Call `planDisagreements(tuning, cases, rubricPin)` with Black Box freezeCases
inputs and the independently reviewed lowercase SHA-256 of the rubric.
Pass two plain JSON runs to the returned `ledger(baseline, candidate)`:
each has the plan's input pin (`pin`), `rubricPin`, a distinct fully qualified
model `revision`, and `results` containing only `{ id, outcome }` records.
Report the pins actually used. Even matching stale pins reject the comparison.

Each paired row in `rows` carries both revisions, both pins, the case ID,
both outcomes and the reason. Only a sole correct answer wins. An observed
abstention can lose but cannot win. Omit missing replies: inspect `missing`
and `complete` before interpreting paired scores. Neither missing pairs nor
training exclusions get winner rows. The ledger trusts declared revisions,
training data and external adjudication; it cannot diagnose internal model
reasoning or authorize promotion. Keep real evaluations separate.
