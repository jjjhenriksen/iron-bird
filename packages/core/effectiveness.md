# Synthetic corrective action review

Run `node --test packages/core/effectiveness.test.mjs` on Node 24.
Call assessEffectiveness(register, action, inspection) with the quarantine
register and the current action. Its scope must match the registered
failure, serial, design and characteristic revisions. The open result
includes an action snapshot. Keep that snapshot with the inspection;
never reconstruct it from later edits.

Supply the authoritative follow-up inspection with a separate ID,
that exact action snapshot, observedAt and outcome. completedAt and
observedAt are positive integers on one trusted sequence. Only a later
pass closes the action. Missing or mismatched evidence leaves it open;
malformed actions and unknown failures block assessment.

This single-observation check neither selects among conflicting reports
nor authenticates the evidence or demonstrates physical effectiveness.
It does not release the item from quarantine.
