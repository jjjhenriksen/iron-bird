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

## Reopen one synthetic CLI run

With Node 24, choose a new file in a private directory:

    node demo/challenge.mjs --record flight.json

Type `challenge`. Inspect the upheld duration finding. To direct the simulated
author, copy the entire displayed `fix duration r1 <disposition-id>` command
from this run. A bare command or a prior run’s ID cannot advance the review.
This binds the choice to the finding, not to a verified identity.
Type `rerun` separately or `stop`. Keep the printed SHA256
separately. In a fresh process replace PIN with that value:

    node demo/challenge.mjs --reopen flight.json PIN

Recording captures the actual board events, student choice and fixed build.
A separate Node process measures the cases. Reopening checks the bytes,
round-trips the events through temporary SQLite and evaluates the archived
records without executing archive content. Expect 225/225 and local days 1/0.
Stop after challenging or directing instead: the incomplete history reopens
blocked. Stopping before a challenge writes nothing. A substituted file
does not match the original pin. Never take a replacement pin from a sender
to establish continuity. This is not authentication or live isolation.
There is no resume. The standalone handoff demo still shows separate examples.
