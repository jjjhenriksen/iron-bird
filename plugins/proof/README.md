# Iron Bird Proof

*Make evidence load-bearing.*

Does 10.04 mm clear a 10.05 mm limit? With ±0.03 mm uncertainty, the
interval crosses the limit. Ask for a better measurement.

Synthetic example · `iron_bird_verify_contract`

## Use and limits

From the repo root on Node 24, build into a fresh directory:

    node plugins/proof/build.mjs "$(mktemp -d)/iron-bird-proof"
    node --test plugins/proof/plugin.test.mjs
    PROOF_SDK=/absolute/path/to/openclaw node --test plugins/proof/plugin.test.mjs

Use the output directory, not this source directory. The build ships the
inspection library and records helper; only the OpenClaw SDK is external.
The first test command uses a registration stub. The second requires a
trusted existing OpenClaw 2026.12.10 SDK root and tests its real entry
helper with a synthetic host API. Neither verifies live Gateway discovery,
permissions or installation. No supported host range is claimed.

Discover openclaw.plugin.json and load the package's openclaw.extensions
entry. The host controls access; registration needs no settings or storage.
Call iron_bird_verify_contract with {contract, observation} where contract
is the complete v1 inspectionContract output for CR-002. Observation carries
schemaVersion, id, projectId, revision, specimenId, designRevision, asBuilt,
conditions and dimension matching the contract scope, plus source, author,
recordedAt (ISO with offset), unit "mm", value and expandedUncertainty.
Use a distinct observation ID. For repeats include previousResult (the last
observation-bearing details). Without it only the single reading is evaluated.
The caller maintains trusted chronology, older IDs and custody.

Read details.status and reason, not tool completion. For 10 ±0.05 mm,
10.04 ±0.03 gives [10.01,10.07] mm, inconclusive. Missing evidence blocks;
invalid contracts and malformed numbers throw. No measurement, execution,
review, archive or release authority. See plugin.test.mjs in the source
for runnable synthetic calls and negative controls.

The schema describes core v1 records. If a provider forces all top-level
arguments to be present, use it only for complete remeasurements. Never
invent missing evidence or strip extra provenance to fit a closed schema.
