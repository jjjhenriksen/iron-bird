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
2. reveal() after all seals. challenge(findingId, actor, text) or
   rebut(findingId, reviewerId, text), then beginVerification().
3. evidence(findingId, actor, text, optionalV1Record) returns a link ID.
   verify(findingId, independentActor, outcome, rationale, evidenceIds)
   records a supplied judgment, not automatic truth. Host checks relevance,
   conditions and provenance. Only upheld and overturned resolve a finding;
   both require linked evidence. For unknown, stale, disputed, inconclusive,
   blocked or conditionally accepted explain missing evidence or conditions.
   dissent(findingId, reviewerId, text) preserves disagreement after a decision.
4. escalate(findingId, actor, text) forwards an unresolved challenge to
   instructorInbox(). Only pass approved summaries as text; no raw chats.
   The inbox excludes attachments and conversation fields. The full private
   report() freezes the run, includes source records and is NOT an inbox.
   Archive its events array in order (Black Box importJSON accepts the
   JSON-encoded array). No grade, release permission or automatic merge.
