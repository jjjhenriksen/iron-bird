# One reviewer collection

Assume one confirmed launch, one call to reviewerCandidate and one
observation per completed wait. At b9ef738 integration/reviewer.mjs:46–60
waits on the same run ID again only for a clean pending or timeout.
Model contradictory replies and failures as error. Success and error stop
collection, as does any second observation. Terminal states stutter.

Bound: one launch and at most two waits. This finite model does not bound
wall time, require host progress, cancel work, guarantee a complete reply
or cover repeated calls on the same handle.

Use Temurin 21.0.4 and tlaplus/tlaplus v1.8.0. Set JAR to the absolute
path of tla2tools.jar. From the repository root:

    set -e
    echo "b6cd3c359d6b9f5ee8af6699fb8e0e87606cbbff644954fbe79fd8f4b68da6f7  $JAR" | shasum -a 256 -c -
    node --test integration/reviewer.test.mjs
    d=$(mktemp -d)
    cp formal/Wait* "$d"
    cd "$d"
    java -cp "$JAR" tlc2.TLC -workers 1 -config Wait.cfg Wait
    java -cp "$JAR" tlc2.TLC -workers 1 -config WaitMutant.cfg Wait

Expect 13 distinct states and an empty queue. The mutant must exit 12
with Bound violated after the first timeout (launches = 2). The Node
tests check synthetic calls, not live host behavior or full equivalence.

Implementation boundary: reviewerCandidate now admits a single collector
per original in-process handle before invoking the host. Later or concurrent
calls reject even after failure. Keep the first result if needed. This is
tested in integration/reviewer.test.mjs, not proved by the one-call model.
It does not deduplicate different handles or survive process restarts.
