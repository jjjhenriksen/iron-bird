# Gateway dispatch qualification (466)

Local control, Node 24: `node --test scripts/gateway-dispatch.test.mjs`.
The fixture fabricates all streams. It cannot demonstrate Gateway behavior.

## Operator-only protocol

Use only an already authorized disposable Gateway and an approved route for
two sequential tool-disabled synthetic jobs. No access or adapter? Block.
Do not install a method, widen history, enable delivery or substitute direct
model calls. Keep the adapter and raw audit private. Review the adapter as
trusted executable code: no logging, startup jobs or external delivery.

From a clean checkout of the exact reviewed revision, supply a local ESM
adapter with these named exports:

- `agentId` and `gatewayBuild`: actual authorized reviewer and build identity.
- `host.run(request)`: forward the unchanged launcher request once to the
  Gateway subagent runtime. Return its actual sessionKey and runId.
- `dispatchEvent(runId)`: fetch the unique independent Gateway admission
  record before waiting. Return observed runId, sessionKey, taskId,
  reviewerId and promptSha256 (lowercase hex SHA-256 of exact UTF-8
  message including marker). Reject ambiguity. Do not echo the request,
  infer fields from the query or reconstruct from the terminal result.
  Missing support blocks qualification. Check the receipt against the
  retained admission records: prior = metrology, current = statistics.
  These are synthetic assignment labels, not distinct model identities.
- `host.waitForRun({runId, timeoutMs})`: return the runtime observation;
  a successful terminal delivery needs status ok, visible terminalReply
  with original text, and observed runId, sessionKey and completionId.
  Use delivery metadata, not the request, for these identities.
- `terminalEvent(runId)`: independently look up the unique successful
  completion in the trusted Gateway audit stream. Return its runId,
  sessionKey, completionId and textSha256 (lowercase hex SHA-256 of exact
  UTF-8 terminal text including the marker). Reject ambiguous events.
  Never populate this from the wait result. If either source lacks actual
  IDs or the independent digest cannot be obtained, stop as blocked.

With the external adapter path in ADAPTER, run in a private directory context:

```sh
test -z "$(git status --porcelain)" &&
  node scripts/gateway-dispatch.mjs --disposable "$ADAPTER" "$(git rev-parse HEAD)"
```

The coordinator pins three synthetic rows, asks for x=0.5 twice and expects
[[1,10],[3,20]] plus each launch's own ending. After collecting the first,
the harness offers that actual reply and audit event to the second handle's
identity gate. It must reject them as foreign before collecting the fresh
reply on that same handle. This is a local replay at ingress, not a stale
event injected into Gateway storage. No retry launches. Reconcile outstanding
runs and dispose of sessions through the operator's existing procedures,
including on timeout or unconfirmed launch.

Require exit zero, matched, stale rejected, two counts of 2, matching
launch/terminal run and session hashes within each job and distinct runs,
sessions and completions across jobs. Compare SHA-256 fingerprints against
private logs and verify source revision, build and route before recording
the sanitized JSON and environment. A match alone cannot authenticate an
adapter, establish live provenance, reviewer isolation or sealing. Nonzero,
missing logs, synthetic adapters or uncertain provenance block live acceptance.
