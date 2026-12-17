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
