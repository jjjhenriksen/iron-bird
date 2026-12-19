# Iron Bird Risk

*Make evidence load-bearing.*

What could happen if a component fails? Follow each effect to its hazard and
mitigation, then inspect the evidence behind that mitigation.

Synthetic example · `iron_bird_risk_inspect`

## Use and limits

From the repository root on Node 24, run
`node plugins/risk/build.mjs /tmp/new-risk-artifact` with a fresh destination.
Use the output directory, not the source, with the host plugin SDK.
Core travels with it; no Review Board or other plugin is required.

Call `iron_bird_risk_inspect` with a mode pin (schemaVersion 1, projectId,
revision and initiating id) and synthetic records. Map one FMEA worksheet
row to Core nodes: mode → effect → hazard → mitigation → evidence.
Each node has its own pin, kind, text, source and next (local ID array).
Use separate branches for competing effects. Only reachable paths are shown.
Mixed projects or revisions invalidate the whole request. Sources are supplied,
not authenticated. A linked check does not settle residual risk.

Run `node --test plugins/risk/risk.test.mjs` for an isolated SDK fixture,
not a live Gateway test. No physical test or release is authorized.
