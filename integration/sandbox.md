# Snapshot check in a provisioned sandbox

From a trusted coordinator on Node 24, with the intended CLI context already
selected and the pinned input mounted read-only at /sandbox/snapshot:

    import { sandboxCLI, checkSnapshot } from './integration/sandbox.mjs'
    const reader = sandboxCLI({ runtime: 'openshell', target: 'demo' })
    await checkSnapshot(reader, expectedSHA256)

Choose docker or podman with a container name instead, or kubernetes with a
pod target plus namespace and container. Use a dedicated single-task pod
and protected cluster context. Kubernetes orchestrates workloads; it does
not by itself guarantee isolation. Never take target selection from a
submission. Swap adapters between jobs, not during a job. Custom adapters
supply a runtime label and a checksum closure returning GNU sha256sum stdout
for that path. No host fallback. A CLI timeout is not remote cancellation.

The coordinator owns provisioning, trusted image and CLI selection, policy,
audit and cleanup. A matching digest checks reported bytes only: not an
isolation receipt, peer denial, live reviewer run or authorization to seal.
Test command shapes without provisioning: node --test integration/sandbox.test.mjs

For a synthetic filesystem diagnostic, call
`checkCanary(reader, pin, canaryPin, control)` with a sandboxCLI reader.
Supply a trusted independent control that hashes the existing fixture in
the same pinned image outside the restriction and returns GNU sha256sum
stdout for /ib-private/canary. Keep target, policy and image fixed.
The reader must confirm /sandbox/snapshot before and after a clean exit
code 1 with empty stdout and only the English permission-denied diagnostic
for the canary. Other CLI formats are unconfirmed. Fixture identity and
control provenance are host assumptions. This cannot attest session isolation.

## Require the check before sending a review

From a trusted coordinator with the fixture above, use the protected entry
point instead of calling dispatchReview directly:

    import { dispatchProtectedReview } from './integration/dispatch.mjs'
    const review = await dispatchProtectedReview({ reader, canaryPin, control },
      spec, { ...policy, pin: expectedSHA256 }, signals, snapshot, run, deliveries)

The exact UTF-8 snapshot must match the independent pin. A missing CLI,
readable canary or changed second checksum stops this path before any
reviewer starts. Do not retry via the unprotected entry point. For a
completed review, inspect review.filesystem separately from review.receipts.
The filesystem check does not sandbox the model or establish peer isolation.
The coordinator must retain the provisioned target through the check.
Reproduce with synthetic CLI and host: node --test integration/bridge.test.mjs
