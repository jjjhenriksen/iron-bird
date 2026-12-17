# Count observed tests, not files

On Node 24, run `node --test scripts/coverage.test.mjs`. From a clean
checkout try this synthetic reporting example (not product evidence):

```sh
node --input-type=module - "$(git rev-parse HEAD)" <<'JS' | node scripts/coverage.mjs
const revision = process.argv[2]
const environment = [process.version, process.platform, process.arch].join('-')
const plan = ['a','b','c','d'].map(id => ({
  id, requirement: 'example', level: 'local', mode: 'simulated'
}))
const results = ['passed','failing','skipped'].map((status, i) => ({
  ...plan[i], revision, environment, status
}))
console.log(JSON.stringify({revision, environment, plan, results}))
JS
```

Expect exit 1: two executed (one passed, one failing), one skipped and
one blocked because d has no observation. Remove a's result: only the
failure executed and two are blocked. Exit 0 requires every planned
case to pass. Invalid input exits 2 without printing raw diagnostics.

Supply one JSON batch per revision and environment. Plan every case before
the run. Use unique test IDs and sanitized labels. Normalize actual runner
outcomes to the shape above; use blocked for missing prerequisites. Each
result must match its plan and run context, including the full lowercase
Git SHA. Duplicate or unknown IDs invalidate the batch. Read groups by
requirement, [profile](profile.md) level (local, integration, live) and
mode (simulated, replay, live). The cases array retains the test IDs.

This offline reducer neither launches tests nor authenticates input.
It cannot detect omitted plan entries or establish suite completeness.
Live levels and live evidence always remain blocked here, even for an
asserted pass. Never use this report as a host receipt or release decision.
