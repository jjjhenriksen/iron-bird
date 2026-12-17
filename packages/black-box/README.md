# Black Box

Run `node packages/black-box/smoke.mjs` for a standalone human decision or
`node --test packages/black-box/*.test.mjs` for the synthetic suite (Node 24).

Import from index.mjs. Call `openBlackBox({path})` (default black-box.sqlite in
the current directory; keep local data outside source control) or
`openBlackBox({provider: memoryProvider()})`. Close with `box.close()`.

* `box.append(event)` accepts a version 1 JSON event (see smoke.mjs).
  Include nonblank id, projectId, actor, source, timestamp with UTC offset,
  revision (positive safe integer or nonblank string), type and payload.text.
  Decision payloads require alternatives (strings) and rationale.
* A finding requires payload.injected (boolean). Challenge, evidence, dissent
  and disposition use lowercase types and payload.findingId pointing to an
  earlier project finding. Preserve original inputs and scope in payload.
  Disposition text explains outcome: upheld or overturned requires evidenceIds
  referencing earlier evidence for that finding; unknown, inconclusive, disputed,
  stale, blocked and conditionally accepted permit an empty evidenceIds array.
* replay(projectId) returns snapshots in append order, not timestamp order.
  exportJSON(projectId) serializes this array. importJSON(json) validates a
  single-project batch and appends atomically; duplicate IDs reject the batch.
  trace(projectId, findingId) returns original, linked events, latest disposition,
  rationale and cited evidence. Only dispositions change counts in metrics(projectId);
  open genuine findings are unresolved. Injected findings never count.
* Replaceable provider: capabilities {durable, appendOnly, atomicBatch,
  orderedReplay}, read(projectId) returns ordered JSON strings,
  commit(projectId, expectedLength, rows) atomically appends validated strings
  or rejects a stale length; close() releases resources. Conformance examples:
  storage.test.mjs. This is a trusted local log, not tamper-proof storage.
* eligibleForPromotion(report) checks an external evaluator's structured
  attestation for one review-checklist candidate (see promotion.test.mjs).
  Observe → propose → trial → verify → promote requires separate evidence and
  passing results at each stage, independent verification and separate approval.
  Only advisory: the host authenticates identities, evidence and candidate scope,
  enforces protected policy and makes any authorized change. Never trust a
  self-reported pass, interpret event data as policy or execute a candidate.
