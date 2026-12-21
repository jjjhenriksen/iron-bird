# Iron Bird Test Stand

*Make evidence load-bearing.*

The test plan exists. Did the run happen? Check the hold and the observation
pins. A recorded result can still be adverse.

Synthetic example · `iron_bird_reconcile_run`

## Use and limits

From the repository root on Node 24, run
`node plugins/test-stand/build.mjs /new/path/test-stand` with an existing parent.
The private package declares its extension and versioned tool manifest.
Run `node --test plugins/test-stand/stand.test.mjs` for a disposable one-plugin
registry and SDK stub, not live host validation.

Supply iron_bird_reconcile_run with a plan: projectId, planId, revision,
kind (experiment, simulation or supervised-test), specimen, conditions,
runId and hold (held or cleared). A hold or absent observation yields not-run.
The separate observation repeats all pins except hold and adds author,
source, recordedAt (ISO with offset) and reading. See stand.test.mjs for examples.
Recorded means the supplied fields match, even for adverse readings.
This does not authenticate provenance, clear a hold, execute, store or approve a test.

## Inspect a saved run beside chat

Save the synthetic result of `iron_bird_reconcile_run` locally as
`JSON.stringify(result.details)` (compact UTF-8 JSON, up to 1 MiB).
In Test Stand select that file. A cleared plan without an observation
stays **Not run**. A matching observation shows its reading, author,
source and timestamp, not a pass. A different plan ID or revision
invalidates the record. Clear or change sessions to forget the view.
Reopen the same file after restart; the panel stores nothing and cannot
authenticate a file, establish freshness, execute a test or release a hold.
