# Paired correction: exact identity labels

Run `lean +leanprover/lean4:v4.36.0 formal/Separation.lean` (Std only).
The three axiom reports must exclude sorryAx. Run
`node --test integration/paired-correction.test.mjs` separately.

For arbitrary finite lists of labels, internal uniqueness on each team
and exclusion of every reviewer from the correction team are together
equivalent to uniqueness across their concatenation. Order does not matter.

Mapping at cc39338: integration/paired-manifest.mjs checks two distinct
reviewer IDs; integration/handoff.mjs requires distinct student, implementer
and runner IDs; integration/paired-correction.mjs checks both reviewers
against that team. This models only the ID predicate, not a sufficient
condition for a successful replay or a proof of the JavaScript implementation.

Negative controls: reviewers 1 and 2 cannot be checked against builder 4
alone because reviewer 1 could rerun the correction. Five distinct labels
also fail principal separation if labels 1 and 5 resolve to the same person.
The host must authenticate and canonicalize identities before relying on
this rule. The theorem grants no permissions or live isolation assurance.
