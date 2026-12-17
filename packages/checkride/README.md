# Checkride

Node 24, no install. Run `node --test` here and `node smoke.mjs` for
a synthetic flight. See smoke.mjs for the complete coordinator example.
The fixture demonstrates protocol behavior, not a live independent review.

## Trust boundary

Only a trusted coordinator holds the board, supplies canonical actor IDs,
passes protected instructor policy (required IDs include the original roster;
minimum defaults to two), checks real agent identities and authorizes access.
Do not derive policy or roles from student inputs. Persist additions in the
protected roster before a subsequent run. Use triggers(signals, threshold)
with boolean manual/pr/milestone/studentFlag and numeric change. Empty reasons
means skip. The host enforces allowed(role, action) before dispatch; never
give reviewers write tools. No implementation or merge operation is exposed.

1. createCheckride(spec, policy) pins a v1 envelope, string scope, agent
   reviewers and optional controlled injected findings. Give each fresh
   isolated reviewer only its own sessions entry and the same read-only
   snapshot. Host must enforce isolation and bind replies to tasks; UUIDs
   alone are not authentication. seal(sessionId, [{id,text}], runId) once
   per task, including empty arrays. Use project-unique finding IDs and a
   sanitized external run reference (null for simulations). Seals are private
   in-memory snapshots, not signatures or durable storage.
   Before reveal, call withdraw(sessionId) for a confirmed withdrawal, even
   if that reviewer already sealed. This permanently aborts collection.
   Start a new board with fresh sessions and collect every seal again.
   The host must authenticate withdrawal and handle outstanding runs;
   aborting the board does not cancel them or undo an earlier reveal.
2. reveal() after all seals. challenge(findingId, actor, text) or
   rebut(findingId, reviewerId, text), then beginVerification().
3. evidence(findingId, actor, text, optionalV1Record) returns a link ID.
   verify(findingId, independentActor, outcome, rationale, evidenceIds, limits)
   records a supplied judgment, not automatic truth. Host checks relevance,
   conditions and provenance. Only upheld and overturned resolve a finding;
   both require linked evidence. For unknown, stale, disputed, inconclusive,
   blocked or conditionally accepted, supply a nonblank rationale and
   limits such as { nextEvidence:'Obtain dated arrival record' }. Conditional
   acceptance also requires nonblank limits.conditions and linked evidence.
   Use approved summary strings: the latest unresolved reason, nextEvidence
   and any conditions appear in conclusions and escalated inbox items.
   Before a judgment, unknown/disputed describe workflow state only.
   dissent(findingId, reviewerId, text) preserves disagreement after a decision.
4. escalate(findingId, actor, text) forwards an unresolved challenge to
   instructorInbox(). Only pass approved summaries as text; no raw chats.
   The inbox excludes attachments and conversation fields. The full private
   report() freezes the run, includes source records and is NOT an inbox.
   Archive its events array in order (Black Box importJSON accepts the
   JSON-encoded array). No grade, release permission or automatic merge.

## Host receipts for an independent review

For a formal run the trusted coordinator must set protected policy.pin to the
SHA-256 hex of the exact snapshot before dispatch. Omission is for standalone
fixtures only (report.isolationEvidence = "unattested"). Reject unattested
reports for live acceptance. Instead of a run string, pass this third argument
to seal for each pinned task, from the host only:

    { taskId: task.sessionId, reviewerId, revision, pin, fresh: true,
      isolated: true, readOnly: true, runHash, sessionHash,
      peerAccess: "denied", denialHash, deniedAt }

Hash trimmed host run and external session IDs and the task-specific peer
read denial audit record separately (lowercase SHA-256 hex, unique per field
within the board). Use the same clock for board and denial: deniedAt is UTC
ISO with milliseconds. The board checks creation through seal inclusive;
the integration bridge also rejects denials before that reviewer's run
callback is invoked. Dispatch and seal timestamps are both valid. Retain
sanitized audit evidence binding the actual denial to this task and session.
The board checks references before collecting findings. "host-receipts" means
structural validation only: the host must authenticate records, prevent reuse
across boards and enforce isolation until reveal. Hashes do not prove a live run.

## Reopening a project

For additive rosters use createProjectCheckride(spec, protectedRoster, minimum).
Start with the instructor's projectId, required IDs and explicit minimum.
Store the returned roster in trusted project storage before dispatching the
returned board. Load the latest roster for every subsequent board. The optional
third argument can raise the floor, never lower it. Supply any current snapshot
pin alongside the roster each time; session IDs and pins are not carried over.
The caller protects storage and serializes updates. This local JSON handoff
cannot authenticate a roster or detect rollback to an older copy.

## Instructor conversation references

The trusted coordinator binds instructorReferences(board, readGrant) and
supplies an authenticated recipient and finding ID to the returned lookup.
The synchronous reader must return the current instructor grant on every call
(see references.test.mjs). Only pending escalations qualify. The opaque
conversation: token is not access authority. Recheck permission at the
destination; revocation cannot retract an already displayed reference.
This synthetic adapter neither authenticates people nor reads transcripts.
Keep private text out of finding and event summaries, which are exported.

## Synthetic reviewer capacity

Use one shared `const acquire = reviewerSlots(2)` from `./slots.mjs` per
coordinator. Call `acquire(tenant, job)` with trusted canonical IDs. Start work
only for `admitted`. Keep the lease until the host confirms the job ended
or never started, then call its `complete()`. A timed-out wait is not a
completion: releasing in the wait's `finally` could oversubscribe the tenant.
Skip an already active job and retry a deferred job after capacity
returns. Completion returns true only once. Finished IDs may be reused.
This in-memory exercise provides no durable queue, cross-process quota,
identity verification or host isolation.

### Five-discipline synthetic plan

Call `planFive({ id, projectId, revision, scope, pin }, profiles, principalByActor)`
from board.mjs in the coordinator. Supply a trusted snapshot SHA-256 pin,
one agent profile (`{ id, kind:'agent', discipline }`) each for aerospace,
civil, electrical, mechanical and software, and a trusted Map from actor ID
to canonical principal. Keep the board and roster private. Each assignment
contains one session, question and pin. Planning does not dispatch, verify
the snapshot bytes, authenticate principals, or demonstrate isolation.
Run `node --test packages/checkride/board.test.mjs` from the repository root.
