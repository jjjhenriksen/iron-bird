# Two-event crash atomicity

One writer stages two ordered events after an unchanged prefix. A single
marker publishes the entire batch. Restart may occur initially, after
either write or after publication. Recovery reads exactly the published
prefix, then stops. Atomic says zero or both new events are visible after
recovery. The negative control replaces one publication with two.

At b9ef738 packages/black-box/providers.mjs:37–51 reads in sequence order,
inserts rows inside BEGIN IMMEDIATE and commits once. The marker abstracts
transaction visibility, not the SQLite file format. We assume reliable
marker recovery and intact staged data. This bounded model does not prove
SQLite durability, filesystem behavior, JS equivalence or power-loss safety.

Use Temurin 21.0.4 with JAR set to the absolute path of tla2tools.jar from
tlaplus/tlaplus v1.8.0. From the repository root:

    set -e
    echo "b6cd3c359d6b9f5ee8af6699fb8e0e87606cbbff644954fbe79fd8f4b68da6f7  $JAR" | shasum -a 256 -c -
    node --test packages/black-box/storage.test.mjs
    d=$(mktemp -d)
    cp formal/Crash* "$d"
    cd "$d"
    java -cp "$JAR" tlc2.TLC -workers 1 -config Crash.cfg Crash
    java -cp "$JAR" tlc2.TLC -workers 1 -config CrashSplit.cfg Crash

Expect eight distinct states and an empty queue. The split control must
exit 12 with Atomic violated: Write, Write, Publish, Restart leaves one
event visible. The Node storage suite is a separate implementation check.
