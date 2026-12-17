# Two-seat disclosure safety

In every reachable state of Reveal2, disclosure implies both distinct seats
have sealed. Each seat has one valid delivery and one identical retry, in
arbitrary interleaving. A delayed retry may arrive after disclosure. No
fairness, timeout or eventual progress is assumed. A failed early open
leaves board state unchanged and is omitted.

Mapping at b9ef738, packages/checkride/index.mjs:42–50 and 96–115:
assume a fixed roster with distinct generated sessions, valid findings and
atomic synchronous calls. Deliver abstracts the session lookup and Map.set;
the set union for duplicates models the unchanged seal map after rejection.
Pending counts only model transport. Open maps the collection phase and
size equality to a threshold (equivalent at two because only A and B can
seal), then the transition to examination. Rejected late calls cannot change
the seal set. This is bounded model evidence, not JS refinement, receipt
authentication, isolation, crash recovery or a live concurrency test.

## Replay

Use Temurin 21.0.4 and the official tlaplus/tlaplus v1.8.0 release
tla2tools.jar. Set JAR to its absolute path. From repository root, run in
a temporary directory to keep generated traces outside the checkout:

    set -e
    echo "b6cd3c359d6b9f5ee8af6699fb8e0e87606cbbff644954fbe79fd8f4b68da6f7  $JAR" | shasum -a 256 -c -
    d=$(mktemp -d)
    cp formal/Reveal.tla formal/Reveal?.cfg "$d"
    cd "$d"
    java -cp "$JAR" tlc2.TLC -workers 1 -config Reveal2.cfg Reveal
    java -cp "$JAR" tlc2.TLC -workers 1 -config Reveal1.cfg Reveal

Two seals: 13 distinct states, queue exhausted, no error. One seal:
expect exit 12 and specifically a Safe violation, not a parser failure.
Witness: Init → Deliver(A) → Open; B still has both deliveries pending.
