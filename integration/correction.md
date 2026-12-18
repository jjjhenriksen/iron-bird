# Synthetic correction replay

Run `node --test integration/correction.test.mjs` with Node 24 and writable
temporary storage. The flight fixture supplies Checkride events through the
upheld duration finding, including the separate local-date challenge and
dissent. Ignore later fixture results. Use a Core revision 2 envelope,
append synthetic direction and build records, then run Proof again.

After SQLite close and reopen, require exact event order and content.
Recheck the linked direction, build and outputs with checkFlightHandoff.
Expect 225 minutes for both cases and local day changes of one and zero.
The original 405-minute A measurement fails under the new contract.
Substituting the old contract blocks the handoff.

Black Box preserves even incorrect submissions. Rejection is by the
replay evaluator, not storage. IDs and times vary; outcomes are fixed.
The build digest pins the exact UTF-8 source sent to a fresh Node process
through stdin. It receives IDs and timestamps only, not expected outputs.
One extra byte blocks launch. Changing the digest in the archived rerun
blocks replay even with correct numbers. Only the fixed test fixture runs;
never execute archive data. A separate process does not authenticate the
synthetic roles, prove reviewer independence or establish live execution.

For a reopened duration trace call checkArchivedFlightHandoff(trace, pins).
It requires the selected finding first, unique event IDs, and the selected
disposition immediately followed by direction, build and rerun evidence at
revision 2. It checks the project, finding, actor and event pins and passes
only those embedded records to checkFlightHandoff. A later event requires
a separately reviewed trace boundary; do not silently trim history.
Run node --test integration/handoff.test.mjs for wrong actors, omissions
and order changes. Trusted trace selection and independent pins remain
assumptions; matching a recorded actor is not authenticating a person.
