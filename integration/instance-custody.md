# Checkride #33: require instance ownership

For the isolated qualification artifact only, run on Node 24:

    node plugins/review-board/build.mjs NEW_DIRECTORY --qualification
    node --test integration/instance-custody.test.mjs

The ordinary draft build is NOT this artifact. Do not enable its named
cleanup path for a live test. Confirm the artifact pin independently and
invoke only its default registration. Tool arguments and plugin settings
cannot opt out of this profile. The disconnected entry rejects registration.
A missing or incomplete host owner blocks connected launch before dispatch.
Set IRON_BIRD_SDK to a trusted package root to exercise the missing-owner
control with real SDK imports. All host callbacks, principals and operations
in these tests are synthetic. The store program and journal are real.

OpenClaw 2026.12.23 supplies neither the required prompt-time evidence nor
the following trusted extension. OpenShell 0.1.13 DeleteSandboxRequest
takes a workspace, name, allow_missing and request_id. A request ID is for
deduplication, not a target ID. Its response reports which immutable ID was
targeted **after** the operation, too late to prevent misdirected cleanup.
See [the API](https://github.com/NVIDIA/OpenShell/blob/v0.1.13/proto/openshell.proto#L1685-L1696).
Never implement conditional removal as a get followed by a delete by name.

## Required host contract, not a configuration recipe

Only a reviewed host can supply api.reviewInstanceOwner. Its synchronous
assertAvailable() must return true only while the host can attest the
fresh prompt, fence all operations on both original handles, and enforce
exact-instance removal. This is a prerequisite, not evidence of a run.

- createForHandle(handle, request, signal) must exclusively create the
  original lazy OpenShell runtime from the admitted setup, never adopt one.
  request binds name, sessionKey, scopeKey, a fresh ticket and the exact
  frozen facade returned to the Gateway. Fence *all* setup and subsequent
  access, including ordinary Gateway operations outside the store. Retain
  an independent private creation audit linking the ticket to the request
  and instance. Return those request fields, handle, created:true and two
  nonempty strings: immutable instanceId and generation. No re-provisioning.
- At prompt preparation independently project freshWorkspaceEvidence as
  required by the Review Board plus instanceDigest: SHA-256 of UTF-8 compact
  JSON for ["ib33/instance",ticket,name,scopeKey,sessionKey,instanceId,generation]
  from that same owner and facade. Do not copy a plugin observation.
- commandExact(handle,binding,command) must atomically target that instance
  and generation or refuse, honor cancellation, and return ticket, instanceId,
  generation and output. binding is the request without facade plus instanceId
  and generation. removeExact(handle,binding) must enforce the same condition
  before removal and return those identifiers and removed:true. Finally
  confirmAbsent(binding) must independently attest absence with true.
  The backend also requires a positive SDK miss. Neither silence nor a
  timeout qualifies. No operation falls back to name-only removal.
- A flushed private intent precedes create. A matching receipt adds a
  separate instance digest, even on late completion. A lost response, missing
  key, changed generation, uncertain removal or unknown absence keeps the
  obligation open. Reconcile privately; never delete from digests alone.
  Restart is not a retry mechanism. Files are not power-loss guarantees.

The host contract is deliberately unimplemented on stock OpenShell. This
profile cannot itself authenticate a host, confer privileges, or prove
that its host obeys the contract. A simulated owner is not a live adapter.
