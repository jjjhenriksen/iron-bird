# Synthetic tenant lifecycle

Run `node --test administration/tenants.test.mjs` on Node 24.
One in-memory registry reserves case-insensitive ASCII slugs, including
retired names. Each tenant has one exercise, a private session directory
and its own rubric and attempts. Only the host holds provisioning, issuance,
retirement and restoration controls. Give clients only the service and their
own session. Retirement clears sessions, not historical attempts.

Keep the exact retirement receipt on the host. Restoration requires it
once and callers need fresh sessions. No persistent storage, real accounts,
process isolation, or revocation of previously returned data is modeled.

The host appends synthetic Black Box events through each tenant handle.
Expose registry.evidence to clients, never the provisioning handle. Search
(payload text), inspect (event ID) and exportJSON take the current opaque
session and local project ID. Both synthetic roles can read all projects
within their own tenant. Retirement revokes all read bindings, not previously
returned copies. This in-memory boundary is not live Gateway isolation.

## Opt-in paired exports (synthetic, same registry only)

Before export, the coordinator retains an independent plain object with
exactly these fields: `tenant` and `namespace` from the intended provisioning
handle’s frozen `origin` (canonical slug and per-store UUID), a fresh
`requestId`, and trusted review pins `executionId`, `projectId`, `revision`,
`archiveSha256` and `manifestSha256`. Never derive expectations from the
returned packet. The registry cannot detect copying pins from a receipt.

Call `registry.exportPaired(session, requestId, manifest)` with compact
manifest text. The session selects the actual store; the manifest selects
the local project. Keep the original frozen receipt with the archive and
manifest. Export alone does not validate them. Call
`registry.verifyPaired(expected, packet)` before accepting the result.
It requires the issuing registry’s receipt, compares the entire context,
then runs the paired content verifier. A match remains `authenticated:false`.
Copied or serialized receipts lose object identity. This is not a signature,
a replay guard, or evidence of live access control. Identical bytes alone
cannot identify a store; the receipt identifies the export operation.
Ordinary client reads are unchanged.

Run `node --test integration/paired-manifest.test.mjs` for the equal-byte
tenant switch, artifact changes and revocation controls.
