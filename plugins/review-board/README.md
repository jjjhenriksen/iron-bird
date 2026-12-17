# Plan a synthetic Checkride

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

The manifest lists both tools, but only the planner registers by default.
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
