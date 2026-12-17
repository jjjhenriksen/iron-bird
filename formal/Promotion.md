# Protected controls across advisory promotions

Run `lean +leanprover/lean4:v4.36.0 formal/Promotion.lean` (Lean commit
611c117bfaf7b7ae1cfcf246ce6fba31e8f509e9, Std). All three declarations report
no axioms.

Induction over every finite decision list preserves the complete controls
record: evaluation criteria, permissions and policy, modeled as immutable
version IDs. An eligible checklist adds a recommendation; rejection leaves
state unchanged. The negative control lets a recommendation write its ID
to policy. One recommendation changes policy 3 to 4.

The recordsEligible theorem rules out a vacuous implementation that
ignores all recommendations. In a temporary copy replace the some branch
of step with `| some _ => s`. The preservation theorem still checks, but
recordsEligible fails.

At 6baf1a8 packages/black-box/promotion.mjs eligibleForPromotion checks
the checklist target and five stages. packages/black-box/evidence.mjs
simulatePromotion checks signed evidence. Both return booleans, not
policy writes. The recommendation list is model bookkeeping. Assume
immutable versions, no external writes and no shared mutable references.
This does not verify JavaScript equivalence, signature correctness or
downstream enforcement. Run node --test packages/black-box/promotion.test.mjs
packages/black-box/evidence.test.mjs in a single command for fixture checks.
