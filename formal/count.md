# Seal accounting before reveal

Run `z3 formal/count.smt2` with Z3 4.15.3. The first three queries
return unsat: no violation at initialization, after one legal seal, or
at equality with a session still missing. A fully sealed board is possible
(sat). The weakened rule also returns sat: n=2, seals=1, missing=1 suffices.

For a fixed board of at least two distinct assigned sessions, seals and
missing are nonnegative and sum to board size. Each successful first seal
moves one session from missing to sealed. Other collection steps leave
counts unchanged. This assumes serialized transitions and stable IDs.

At 93e43b6 packages/checkride/index.mjs:43–48 builds the roster and empty
Map. Lines 96–109 restrict insertion to an assigned, unsealed session.
Lines 110–117 abort on withdrawal and require collection phase and exact
size equality for reveal. See Roster.md for the separate membership proof.
Run `node --test formal/seal-traces.test.mjs` for bounded JS checks, not
general correspondence. Counts do not authenticate sessions, establish
host isolation, or guarantee eventual reveal.
