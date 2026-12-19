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
