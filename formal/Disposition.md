# Unresolved is not an unconditional pass

Run `lean +leanprover/lean4:v4.36.0 formal/Disposition.lean` with Lean
611c117bfaf7b7ae1cfcf246ce6fba31e8f509e9 and Std. Both printed axiom lists
contain only propext. No sorryAx.

For every modeled outcome and either value of independentPass, unknown,
inconclusive, disputed, stale, blocked and conditionally accepted all deny
unconditional passage. The positive control allows an overturned finding
with an independent pass. The negative control changes only stale to true:
stale with no independent pass refutes Safe.

Mapping at b9ef738: REQUIREMENTS.md item 5; packages/checkride/index.mjs
lines 6–7 and 142–174 distinguish the two resolved outcomes from the six
others. Conditional maps to "conditionally accepted". Resolution means
finality of a finding, not approval of a design. The independent input
stands for all other requirements, including remediation where necessary.
packages/proof/records.mjs invalidate retains the old status for history;
the model assumes the current disposition is supplied, never previousStatus.

This exhausts a finite policy model, not all application states. It does
not prove correct invalidation, evidence freshness, JS equivalence or that
every consumer enforces this rule.
