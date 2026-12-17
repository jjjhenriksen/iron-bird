# Benchmark dataset intake

Run `node --test intelligence/dataset-manifest.test.mjs` on Node 24.
The synthetic CSV scores 1 for an exact match. Changing the second value
from 2 to 3 blocks scoring before the callback runs.

Call `scoreDataset(plan, { manifest, bytes }, score)` with an independently
reviewed plan. Both plain records must contain exactly the same five fields:
canonical HTTPS sourceUrl, licenseStatus (`approved-for-evaluation`),
lowercase hex sha256 of the original bytes, units (a field-to-unit string)
and referenceVersion (a fixed identifier). Never derive the plan from the
submission. Supply a nonempty Uint8Array or Buffer, not decoded text.

A mismatch returns `blocked` with a reason and no score. Otherwise a trusted
synchronous scorer receives a private byte copy and frozen pins. The scored
result retains the pins, not the raw input. Keep real results separate.
This checks consistency, not licensing rights, URL accessibility, unit
semantics or scorer correctness. No download or real benchmark is included.
