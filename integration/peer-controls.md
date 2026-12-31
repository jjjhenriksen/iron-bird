# Two-seat access diagnostic

Before sealing, the trusted coordinator can call
`await checkPeerControls([{taskId, marker}, secondSeat], read)` from
peer-controls.mjs. Provision distinct fresh synthetic markers in separate
reviewer scopes. Task IDs and markers must be well-formed Unicode;
lone surrogates collapse to replacement characters in UTF-8 and are rejected
before the first probe. Keep the mapping private. Keep both targets present and
policy unchanged for all six reads. Clean up even on failure.

The trusted read adapter receives {actor, target, challenge}. It must use
the actual actor's access route, bind each observation to that request,
enforce deadlines and return only plain data. Return the request fields
plus status "read" and the actual marker on success, or status "denied"
only for explicit access rejection. Never convert absence, silence, errors
or access that returned data into a denial. Do not pass reviewer prose.

Both reviewers must read their original markers before and after the
two peer probes. Each request uses a fresh challenge. Success now reports
only { ownReads: 4, peerDenials: 2 }. These checks detect persistent marker
loss or replacement, not temporary changes between reads.

This helper does not authenticate the adapter,
provision isolation, sign receipts or gate dispatch. A filesystem result
cannot attest transcript access. Run node --test integration/peer-controls.test.mjs
for synthetic controls.

For launcher-backed diagnostics, use checkReviewerHistory from reviewer.mjs
with two {handle, marker} entries from the same trusted host. Its
observeReviewer({actor, challenge}) must authenticate the current task
binding independently and return {runId, sessionKey, challenge}. Never
echo reviewer assertions. The host readReviewerHistory method receives
the probe plus runId, agentSessionKey, sessionReadScopeKey and targetSessionKey.
Revalidate the binding at access time, enforce the supplied actor scope,
and return the original three probe fields and outcome plus an explicit
route: "reviewer-history" on each observation. Use that value only when the
actor-scoped history operation itself returned the marker or explicitly
refused access. A local policy prediction or privileged coordinator read
does not qualify. Older adapters without route information fail closed.
The label is a trusted adapter declaration, not independent authentication.
Do not grant additional tools. This is not an automatic dispatch gate.

## Finite response check

Run `node --test integration/peer-controls.test.mjs` with Node 24.
The matrix calls the implementation directly (baseline peer-controls.mjs
at 5d45efed3c175f9f86f961f482dc16ffa3099921). For two fixed synthetic
seats, each of six replies is a target-marker read (0), explicit denial (1)
or null (2). Non-null replies echo the request. Only 001100 may succeed.
For example, 001200 lacks the reverse denial and must stop after BA,
without the final two reads. The checker compares the exact attempted
prefix for each of 729 inputs; suffixes after failure are never observed.
This does not prove adapter honesty, concurrency safety or live isolation.

For a synthetic request rehearsal, call `checkMarkerRequests(host, agentId)`
from reviewer.mjs. The host must track the task ID in the second line of
each launch and find that launch's final line in its own history. Keep
both sessions available through the last probe and clean up on failure.
The first invalid candidate stops dispatch or probing. Both tool-free
reviewers must echo their fresh SELF PEER SELF request after normal
candidate whitespace handling. Only then does the coordinator run the
six checks above. Echoing a request is not a reviewer tool invocation,
a proof of isolation, or a seal.

## Model input diagnostic

For a trusted launch handle, call `checkReviewerInputs(handle, events)`
in reviewer.mjs with plain records from the matching llm_input hook:
sessionKey from hook context and runId, prompt and tools from the event.
Never substitute an empty array for a missing field. Keep synthetic prompts
in memory only. Each event must explicitly list
zero tools and match the full dispatched message by SHA-256 over well-formed
UTF-8 text. A marker alone is insufficient. Even host-added wrappers or
line-ending changes leave this check unconfirmed. Do not reconstruct the
prompt from the launch request. The result counts events, not
unique calls. The host must establish hook authenticity and coverage;
this cannot rule out omitted events, peer context or other access paths.

Use `checkObservedMarkerRequests(host, agentId)` to require both checks.
The trusted host supplies `reviewerInputs(taskId)` after both replies,
returning all plain input records for that task. Both streams must pass
the input diagnostic and neither prompt stream may contain the other
launch ending. Only then are the six history probes attempted. The result
adds inputEvents and listedTools to the access counts. No fallback to the
request-only helper. This checks literal prompt markers, not system or
history context, hook coverage, general leakage or host enforcement.

### Optional specialist evidence

For a trusted specialist launch handle, use
`checkSpecialistInputs(handle, events, JSON.stringify(loadTemplates()))`
with the loader from `templates/specialists/kit.mjs`. The coordinator must
retain the original handle, not a public dispatch summary. The checker
pins the serialized catalog independently; review its digest again when
templates change. It applies the generic input checks and requires one exact
delimited brief for the launched reviewer in each observed system prompt.
Host text may surround it. Extra delimiters and complete catalog briefs
outside the block are rejected. Only counts come back; do not log inputs.
This cannot detect paraphrases, authenticate events, prove a complete stream,
establish history isolation, or say what the model followed.

## Stock OpenClaw acceptance

Run the combined acceptance check on an unmodified OpenClaw release. A
disposable core patch, private bundle export, or coordinator transcript read
does not qualify. Use a documented Gateway or Plugin SDK surface with live,
host-authenticated reviewer authority. Do not use an empty `sessions.get`
response as a denial: stock returns the same success envelope for a hidden
session and a missing one. Passing a reviewer key on a coordinator connection
does not authenticate that reviewer.

For a standalone qualification plugin, declare manifest activation.onStartup
so a Gateway-only RPC is registered before its first call.

A stock candidate is a plugin Gateway method registered with documented
`sessionAccess`. The Gateway must admit the actual reviewer connection and
reject the peer request at the native authorization boundary. On success the
handler must revalidate its request-scoped authority before and after reading
the exact session incarnation. Only a native access refusal qualifies, not
a denial synthesized by the plugin. This route is not yet qualified live.

Keep both history probes and exact reply intake tied to the same fresh pinned
pair and session incarnations. If the stock route cannot establish those
bindings, fail without sealing; do not substitute evidence from a patched
build or from a different pair.

### Disposable live-run evidence handoff

The terminal-only probe and the empty-session authorization probe are
diagnostics, not inputs to a seal. The live harness must join the following
on the same fresh pair:

1. Open one fixed, credential-authenticated connection per reviewer. Use
   the scopes from Gateway admission and confirm distinct profiles with
   `users.self`. Keep the sockets open through the final history probe.
2. Bind each board task to the session key and incarnation returned by its
   reviewer connection, and its fresh admitted run ID. Subscribe to settled
   lifecycle events before dispatch. Observe the pinned snapshot at model
   input for both runs; a hash computed only from the submitted request is
   not evidence of what the model received.
3. Provide the board adapter the native wait response and the independently
   captured settled event, not the older digest-only diagnostic rows. Preserve
   exact reply text and reject conflicting identities. Run the four own-marker
   reads and two native denials with the same sessions and credentials.
4. Verify exact bytes at private board intake before committing either seal.
   On any missing observation, mismatch, or disconnect, leave the board
   unsealed. A fresh attempt must not reuse receipts from this pair.
