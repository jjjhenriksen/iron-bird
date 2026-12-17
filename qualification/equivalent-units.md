# Equivalent-unit qualification (CR-002)

Production baseline: faa69cec5c03223754bf0c4d9818930b69a3fa00.
From the test commit, record `git rev-parse HEAD` and `node -v`, then run
`node --test qualification/equivalent-units.test.mjs` and `npm run check`.
Missing Proof exports or Node 24 block qualification; do not count skipped runs.

On Node 24.22.1 (macOS arm64), both focused tests passed. Seeds 0–63
each produce 30 synthetic pairs. Both encodings go through the shipped
toMillimetres and inspect APIs. Values and radii use 254 nm ticks;
tolerances shift by −1, 0 or +1 nm at either boundary. The independent
integer oracle accepts if center distance plus radius fits the tolerance,
rejects if distance minus radius exceeds it, and otherwise expects
inconclusive. The test also checks both returned interval endpoints.

Cases run in ascending seed order. On disagreement retain the first
assertion's seed, tick values, delta (nm) and unit; rerun the same command.
Seed 0 retains two zero-radius witnesses: at either limit a test-only
strict containment rule changes accepted to inconclusive. The test requires
that specific disagreement. No production mutation or physical measurements;
bounded examples, not a proof over all inputs.
