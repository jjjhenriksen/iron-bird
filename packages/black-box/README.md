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
  For retries use importOnceJSON(json). It returns the number of new events,
  skipping identical parsed events (including duplicates in this batch).
  Reusing an ID with changed content rejects the whole batch. Object key
  order is immaterial; array order and provenance must match.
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

## Signed checklist simulation

Call simulatePromotion from evidence.mjs with a JSON report, a trusted
review and a Map of evidence IDs to Ed25519 signature buffers. See
evidence.test.mjs for the signed tuple and a disposable evaluator key.
The reviewer supplies the public key, fresh run ID, canonical identity
map and SHA-256 pins for the reviewed checklist and fixed criteria outside
the report. Never take those inputs from the candidate. The evaluator
must validate checklist-only scope and sign only observed stage results.

A true result means only that the five signed passes match the supplied
pins and separation rules. This simulation neither authenticates a live
host nor tracks consumed runs. It never applies a promotion.

## Demo storage choices (Node 24)

Use a SQLite file if you need to reopen a decision history. The replay plugin
uses a fresh memory provider per call; it does not archive the supplied events.

| Black Box provider | Append only | Atomic batch | Ordered replay | Durable: close and reopen |
| --- | --- | --- | --- | --- |
| SQLite file (default) | Yes | Yes | Yes | Same file retains events |
| SQLite `:memory:` | Yes | Yes | Yes | No; starts empty |
| `memoryProvider()` | Yes | Yes | Yes | No; starts empty |

Run `node --test packages/black-box/storage.test.mjs` from the repository root.
The shared checks compare declared capabilities with append order, project
isolation, duplicate rejection without partial writes and reopened history.
Durability here means a normal reopen, not crash recovery or tamper resistance.
Other backends, including PostgreSQL, MySQL and DuckDB, are unsupported in
this demo. These results make no production or distribution commitments.

### Limited rationale export

Import `exportRationales` from `./derivative.mjs`. Pass the box, project ID
and a trusted, audience-specific Map of decision IDs to approved rationale
strings. Missing decisions or changed text stop the export. An empty Map
shares nothing. Review the text itself before approval: the helper does
not detect secrets inside approved prose. This JSON derivative retains
decision order but omits identifiers, other fields and unapproved events.
It is not a replay archive and does not authorize distribution.

### Paired reviewer comparison

In paired.mjs, call `freezeCases(tuning, cases)` before evaluation. Supply
plain prose cases with unique IDs and content, and the union of both training
sets (content required, ID optional). Matching IDs or normalized text exclude
a case. This cannot detect paraphrases or undisclosed training examples.

Call the returned `compare(baseline, candidate)` with two trusted records
`{ pin, revision, results: [{ id, outcome }] }` using the returned pin.
Supply independently adjudicated correct, wrong or abstain outcomes. Omit
failed or missing replies. Scores use only matched eligible cases; compare
coverage alongside attempted accuracy. No pairs means null scores and an
incomplete report. Regressions list previously correct cases now wrong or
abstained. The digest binds the roster and exclusions, not run authenticity.
No promotion. Run `node --test packages/black-box/paired.test.mjs`.

### Check whether test samples also occur in training

Call `auditGroupSplit(groupByRow, training, test)` from overlap.mjs with a
trusted Map from row ID to sample ID and two nonempty arrays partitioning
all row IDs exactly once. Use canonical, case-sensitive NFC strings.
The result counts rows, groups and shared groups without returning labels.
A nonzero sharedGroups contradicts an unseen-sample claim. Zero does not
establish statistical independence, correct grouping or absence of copied
content. This diagnostic does not run automatically or authorize promotion.
