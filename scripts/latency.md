# Synthetic flight review latency

Run `node scripts/latency.mjs` separately from the test suite on a quiet
machine. Record the commit, CPU, OS and Node version. Reference: Apple M3
Pro, Darwin 25.6.0 arm64, Node 24.22.1. Requires writable temporary storage
and IPC. Missing prerequisites or incomplete reports block qualification.
Run `node --test scripts/latency.test.mjs` for deterministic scoring checks.

Each arm forks a new Node worker. Cold starts immediately before fork
(not a machine reboot or filesystem cache flush). Warm timings start at
request send. Both stop when the caller receives the full synthetic
flight packet, including challenge, verification and fresh SQLite replay.
Each arm allows 30 seconds for one cold and 30 serial warm reviews.

Cold budget: 1000 ms. Warm nearest-rank p50 and p95 (15th and 29th sorted
times): 50 and 100 ms. Include failed replies in timing; any failure
regresses the arm. No retries. The second arm delays the final two warm
replies by 150 ms each. Command success requires an in-budget baseline
and a delayed p95 over 100 ms without failed reviews. Inspect both reports.

Wall-clock results vary with load. This is a local caller boundary, not
browser rendering, human response time, Gateway or model latency.
