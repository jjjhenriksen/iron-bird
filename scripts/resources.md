# Local flight teardown budget

From the pinned checkout run `node --test scripts/resources.test.mjs` with
Node 24, writable temp storage and diagnostic reports available. Missing
prerequisites, timeouts or incomplete reports block qualification.

Each arm gets one process and 60 seconds, ten warmup flights and 100
measured flights. Each flight uses a fresh temporary SQLite archive,
replays it and disposes the directory. After each measured cycle the
harness schedules a two-minute timer and either cancels it or retains it.
After yielding and requesting GC, compare every sample with the warm
baseline. Peak positive growth limits: 16 MiB heap used, 64 MiB RSS,
zero active referenced libuv handle growth and zero pending Timeout jobs.
Memory output is bytes. Multiple timers can share one native handle.

Clean should stay in budget. Retain must return a regression (child exit
1), starting at job one and reaching 100 jobs before cleanup. Both tests
should pass. A failed child without the expected evidence is not a win.

These are local synthetic regression thresholds, not a guarantee of
leak freedom. Sampling misses transients, unreferenced resources and
work outside the process. No live reviewers or host jobs are measured.
