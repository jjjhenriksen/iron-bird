# Exact seal coverage

Run `lean +leanprover/lean4:v4.36.0 formal/Roster.lean` (Lean 4.36.0,
611c117bfaf7b7ae1cfcf246ce6fba31e8f509e9, Std only). Both declarations
report propext, Classical.choice and Quot.sound, no sorryAx.

For arbitrary finite lists of session IDs, if seal keys are unique, each
belongs to the assigned list and lengths match, membership is equivalent
in both directions. Order does not matter. If any assigned ID were missing,
adding it to the keys would give a longer duplicate-free subset.
The negative control drops inclusion: [1,3] and [1,2] both have two
distinct IDs but 3 is an outsider and 2 is missing.

At b9ef738, packages/checkride/index.mjs:42–47 creates the fixed sessions
and private seal map. Lines 96–108 check assignment and reject duplicate
seals before insertion. Map keys are unique; lines 110–112 compare map size
to session count at reveal. This is the assigned board, not the minimum
specialist list. Assume stable distinct session IDs, faithful equality and
atomic collection. This theorem does not establish JavaScript correspondence,
host identity, confidentiality, or that every reviewer eventually seals.
