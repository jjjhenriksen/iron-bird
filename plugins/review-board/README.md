# Iron Bird Review Board

*Make evidence load-bearing.*

Does a roster mean the reviewers started? A plan assigns work. Launch is
optional, and an acknowledgment cannot prove isolation.

Synthetic example · `iron_bird_review_plan`, `iron_bird_review_challenge`, `iron_bird_review_launch`

## Find Checkride in chat

For a coordinator workspace, use this note under **Tools** in `AGENTS.md`:

> For Checkride, inspect the tools available in this session. In OpenClaw
> code mode, look for `openclaw__iron_bird_review_plan` to plan and
> `openclaw__iron_bird_review_launch` to start. Use the exact listed name
> and schema. Planning never authorizes launch. Start only on explicit
> direction. If a tool is missing or ambiguous, stop. Do not change
> permissions, substitute another tool or retry an uncertain call.

Some hosts expose bare keys or dotted names instead. For example, to
**locate** the launcher in code mode without calling it:

```js
const names = new Set([
  'openclaw__iron_bird_review_launch',
  'openclaw.iron_bird_review_launch',
  'iron_bird_review_launch'
])
const matches = ALL_TOOLS.filter(tool => names.has(tool.name))
if (matches.length !== 1) throw Error('Checkride launch unavailable or ambiguous')
const launcher = matches[0].name
```

A catalog match is not a launch receipt. Keep the bare keys in plugin
configuration. These spellings do not add aliases or grant access.

## Use and limits

From the repository root on Node 24, run:

    node --test plugins/review-board/plan.test.mjs

This stages the Board alone, reads its manifest, registers the tool with a
simulated host and invokes it. Expect time, dates and units assignments;
wrong pins, missing specialists and unavailable policy must fail. The test
prints a SHA-256 digest and uses an SDK fixture by default. Set IRON_BIRD_SDK
to an absolute path to an existing OpenClaw 2026.12.10 package to exercise
its real entry helper instead. Neither mode tests Gateway discovery or
permissions. To inspect the artifact, supply a new directory to
`node plugins/review-board/build.mjs OUTPUT`. The host supplies the SDK.

Only a trusted host may set pluginConfig: allowPlanning, minimum, required
(specialist IDs), projectId, revision, scope and pin (snapshot SHA-256 hex).
Restrict tool access separately. The tool does not authenticate callers or
compute the pin. See plan.test.mjs for the synthetic request: schemaVersion
1, review id, matching projectId, revision, scope and pin, and reviewers
with id and kind "agent". Use exact identities and revision types.

iron_bird_review_plan returns assignments, not an active board. It starts
no sessions, verifies no isolation and archives nothing. A plan cannot
authorize a challenge. That requires an authenticated actor and authorized
resolver for the original active board after reveal, through this same entry.

## Challenge a finding in an active review

Only the planner registers by default.
The optional reviewHost below is an Iron Bird in-process adapter contract,
not a claim that the Gateway provides these APIs. Never populate it from
pluginConfig, user input or a pack.

A trusted coordinator calls the same entry module's named export
createActiveBoard(spec, policy, workspace, expiresAt) with the protected
snapshot policy (including pin), workspace ID and absolute millisecond expiry.
Keep the returned board and revoke function private. Seal and reveal on that
board. Revoke on loss of authorization or completion; phase checks also deny
late calls. Handles are process-local: plans, exports and objects from a
previous module instance are not restorable handles.

Supply api.reviewHost with two synchronous, request-scoped operations:
authenticate() returns the verified { actor, workspace } for this invocation;
resolveChallenge({ actor, workspace, projectId, checkrideId, revision, pin })
must authorize that actor for this exact review on every call and return the
original board or null. Without both capabilities the tool is unavailable.
No actor is accepted from tool arguments.

During examination iron_bird_review_challenge accepts only projectId,
checkrideId, revision, findingId and reason. Success returns details.eventId
for the linked dispute, not a disposition or archival receipt. Denials reveal
no findings. The standalone test uses synthetic receipts and simulated host
authority even with the real SDK helper; it does not demonstrate live isolation.

## Launch reviewers (opt-in)

A trusted operator can set `allowLaunch: true` and restrict
`iron_bird_review_launch` to the authorized coordinator through OpenClaw's
tool policy. It is optional and not registered without a subagent runtime.
The day-zero planner preset does not opt in. Each required specialist ID
must be a real, separately configured OpenClaw agent ID on the host. The
launch roster must match the configured required roster exactly (2–8);
the planner still accepts additional specialists.

Before dispatch, confirm the host denies all tools to each dedicated
reviewer. Keep the coordinator separate. If you cannot verify the effective
policy, stop. The launcher requests `disableTools: true`; that request
alone did not prevent tool exposure in a qualification run.

After dispatch, match each reviewer’s run and session to the launch receipt.
Check the host’s tool inventory for that run and the record of tool calls.
A reviewer with available tools fails the tool-free check even if it made
no calls. Any tool call also fails. Missing or mismatched evidence leaves
the check unverified. In either case, do not seal. Even a verified empty
inventory with no calls does not establish that reviewers could not read
each other’s work. Test peer access separately before sealing.

Use the plan arguments plus the exact UTF-8 snapshot string (up to 16 KiB).
A mismatched snapshot or roster starts nothing. Each acknowledged launch
has a fresh reviewer session and yields hashes, not raw run/session IDs.
If any launch is unconfirmed, stop and reconcile with the Gateway rather
than retrying. An in-process guard prevents reuse of a review ID for the
same project, revision and pin, with at most 64 attempts per registration.
It does not survive a restart or establish host authorization.

Dispatch acknowledgment is not a reply, an isolation receipt, a sealed
finding, or an archived review. The launcher does not grant history access
or change any role policy. Use synthetic data for qualification.

### Operator job card

The staged entry exports jobCard(job, receipts) to trusted host code only.
It returns plain text, not a reviewer tool or authorization decision. Supply
safe projectId and requestId labels, positive integer revision, provenance
(synthetic, replay or live) and permissions (operation, policy). Resolve
one authenticated observation per operation outside the model. Repeat the
four scope fields on each receipt with operation, boundary (sandbox or
provider), kind (enforcement or prediction) and outcome (permitted or
refused). Missing evidence and predictions remain not observed. The host
must verify attribution and actual execution or refusal; this projection
cannot authenticate a receipt. Never use raw runtime identifiers. No
findings or file contents belong on the card.

### Offline specialist input check

A trusted in-process coordinator can call `registerSpecialistCoordinator(api)`
**instead of** normal registration. Keep the exact object returned by the
launch tool's execute call private in that process. Call
`coordinator.verify(result, eventsByReviewerId)` with one nonempty array of
observed inputs per assigned specialist. Copies, hashes, incomplete launches
and generic seats cannot select a batch. Only counts come back; all verification
failures use one fixed error. Dispose with `coordinator.dispose()` in a finally
block. Verification expires five minutes after registration. Disposal drops
the bindings; it neither cancels launches nor resets the attempt budget.

This checks supplied synthetic events, not their authenticity or completeness,
reviewer isolation, model behavior or sealing. It registers no observation hook.

For synthetic callback evidence, use `coordinator.verifyPairs(result, pairsByReviewerId)`.
Each reviewer supplies a nonempty array of `{ event, context }` records from the
same callback. Both arguments must agree on nonblank `runId` and `sessionId`.
Within one verification, repeated inputs for a seat must agree on its session
ID and different seats must have distinct session IDs. Only the context
supplies the launch key (`sessionKey`); an optional event key must match.
The coordinator checks the original launch, task, brief and empty tool list
for every pair and returns the same counts or fixed error as `verify`.
It retains no callbacks and uses the same expiry and disposal rules.
Matching IDs cannot authenticate a callback or prove that all events arrived,
that sessions were isolated or that anything was sealed. No live hook is registered.

## Check a reopened correction trace (offline)

The packaged entry exports `checkCorrectionTrace(events, pins)` for trusted
in-process callers. It does not register a tool. Pass append-ordered Black Box
v1 events for one project and independently selected pins: exact project ID
and revision; finding, challenge, dissent, response, direction, correction and
rerun event IDs; the original and corrected observation IDs; and the original
and rerun Proof result IDs. See the packaged test for the payload links.

A linked result returns copies of all seven events, including the original
dissent. Missing, reordered, duplicate or mismatched links block the check.
The check does not authenticate the history or actors, decide CR-002, grant
authority, or establish an independent rerun. It changes no launch policy.

### One worker for multiple disciplines

An administrator can set `sharedReviewer: true` in Review Board configuration.
Provision one non-default `iron-bird-reviewer` agent with a dedicated empty
workspace, OpenShell mode `all`, scope `session`, workspace access `none`,
and deny `*` in both agent and sandbox tools. Verify isolation on the host
before enabling launch. The worker remains visible in the Gateway roster.
Each assignment uses a fresh session, not a new agent. Role IDs stay in
the required roster, prompts and receipts. Sessions are not erased after use.
Missing required restrictions block shared launch, not planning. Omit the
option to retain per-role agents. Neither mode attests isolation.

Shared mode requires a distinct packaged brief for every required role before
planning or dispatch. The calibration roster uses `metrology` (an alias for
`metrologist`) and `statistics` (a Review Board-specific brief). Do not use both
names of the same discipline as separate reviewers. Unknown shared roles block
the entire request. Role IDs in packets and receipts remain unchanged.

## Connected private findings (opt in)

**Experimental. Not qualified for live review.** Use a disposable host
and synthetic input. Ordinary OpenShell is not a reviewer-workspace
provider. Without a provider, connected mode stops before dispatch. A
host without the input evidence described below can still start a dedicated
worker, but cannot qualify it. Leave connected mode off on stock hosts.

For a two-role, shared, tool-free reviewer, set Review Board's protected
config.connected to true. The coordinator must be a signed-in owner with
a bound workspace and session. Grant the Review Board plugin conversation
access **only after review**: OpenClaw's hook grant spans the Gateway.
The plugin examines only pending reviewer session keys. It does not grant
reviewers history, filesystem tools or additional privileges. Pin a reviewer
model with no fallbacks. The default path is unchanged when disconnected.

A launch reserves a new ID before dispatch. The coordinator checks each
actual input callback, absence of prior conversation and tools, the exact brief, task,
revision, terminal reply, session generation and sandbox authority. It
uses the callback's private finding lease to check own, peer, own in both
directions. Each own read must return the original marker and match the
candidate. A missing observation never counts as denial. A blocked result
shows the stage, not the findings. Reconcile starts before any retry.

### Dedicated OpenShell provider

Use the dedicated **iron-bird-review** sandbox backend only on
**iron-bird-reviewer**. Require session scope, mode all, workspaceAccess
none, no browser and deny * for both agent and sandbox tools. Register
the stock OpenShell plugin in remote mode with autoProviders explicitly
false and no named providers. Use a reviewed private image and policy:
Python 3 at /usr/bin/python3, OpenSSL 3 at /usr/bin/openssl, a private
writable /tmp and no shared finding directory. The host runs a fixed
store program on the original handle. It does not give a model a shell.
No credentials, receipts or backend names come from tool arguments.

The host must attach freshWorkspaceEvidence to llm_input. It must come
from prompt preparation, not a plugin copying the observed history.
Bind runId, sessionId, sessionKey, runtimeDigest (SHA-256 of the JSON
array of backend ID and runtime ID) and carrierDigest (SHA-256 of the
independently checked projected runtime message as JSON, or null for
empty history). Hash well-formed UTF-8. Neither an empty history nor
a configured sandbox is evidence of the runtime in use. This hook field
is not supplied by the stock hosts tested. Do not grant extra tools or
switch to a coordinator transcript read to compensate.

Each workspace creates a private signing key. For each fresh request
the acting workspace signs its bound identity, target and challenge.
The target checks the signature and file identity before returning a
signed own read or an explicit refusal. Only a successful own read can
return a marker; its signature covers the candidate and marker digests.
No refusal is inferred from a timeout, absence or command failure.

The host records a private pending digest under iron-bird-review-leases
in Gateway state before starting the store. It removes that record only
after key-checked cleanup, runtime removal and a confirmed absence.
If cleanup is uncertain, withhold both findings. On restart, an unresolved
record blocks registration. Reconcile it privately against the original
launch, provider inventory and creation evidence before retiring the
record. A name, digest or timing match alone never authorizes deletion.
Do not repeat an uncertain launch.

On Node 24 with Python 3 and OpenSSL 3, run from the repository root:

    node --test integration/review-backend.test.mjs integration/review-host.test.mjs integration/seat-store.test.mjs

These checks use simulated Gateway and sandbox transport with real local
store operations. They do not qualify a live reviewer. A separate trusted
host adapter can still supply api.reviewHost under the original contract
in integration/finding-leases.mjs. Do not use the test fixtures as adapters.

Supply api.reviewHost from trusted host code only. Its provision({task,pin})
binds a private workspace and returns the original reviewer subagent runtime,
agentId, workspaceId, stageFinding, readFinding and denialReceipt. Each
operation must observe the actual lease. Revalidate both live identities,
pins and pre-seal state on every access. Only the targeted reviewer session
may perform a read. A current-turn runtime carrier requires independent
verifyRuntimeContext validation against the host's own per-run digest. Never
echo a submitted digest or issue a receipt from the coordinator. The provider
must enforce deadlines, reconcile late starts and release all seats via
dispose(checkrideId), including after an uncertain dispatch. See
integration/finding-leases.mjs for exact bindings and connected.test.mjs for
synthetic examples. They are not an implementation of host isolation.

The boundary is the provider's private finding store. It does not demonstrate
a model trying to read another transcript, complete provider input coverage,
OS-level isolation, or peer refusal on any other route. After both seals,
the original board reveals the findings together. They are untrusted data.
Within five minutes of launch the same owner in the same workspace and
session can use iron_bird_review_challenge on a returned finding ID.
The private Black Box journal lives under iron-bird-checkrides in Gateway
state. It persists revealed events and linked challenges, not authority.
Expiry or restart ends the active board. This does not implement a
correction, independent rerun, grade or approval.
