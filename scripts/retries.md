# Audit retry histories

Run `node --test scripts/retries.test.mjs` on Node 24. The synthetic
failure → pass retains log-A at attempt 1 and fails without an exemption.
At clock 100, expiry 101 permits quarantine; expiry 100 fails even if
the latest run is green.

Call assessRetries({ id, attempts, quarantine }, now) in retries.mjs for
each planned test on one revision and environment. Supply complete ordered
attempts with status passed or failing and a sanitized evidence reference
on every failure. Use [] for missing execution (blocked). Invalid records
throw; stop the audit rather than skipping them. Optional quarantine needs
the same id, owner and expiresAt in Unix milliseconds. Use the default wall
clock outside fixtures. Reassess every entry on each run, including passes.

Only passed is success. Quarantined means intermittent, not coverage credit:
report it as failing to [coverage](coverage.md). Persistent failures cannot
be quarantined. This offline helper neither retries nor authenticates logs
or owners. It grants no override to the regression pipeline.
