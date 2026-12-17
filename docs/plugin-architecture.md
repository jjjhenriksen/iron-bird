# Iron Bird: composing an engineering assurance environment

**Decision for the private demo, not an installation claim.** The unit of
composition is a versioned engineering record. A user can inspect a part,
record a decision or plan a review without installing the rest of Iron Bird.
Installed components may exchange records, but may not borrow one another's
permissions. No repository, classroom, central plugin or shared database is
required.

## Capability inventory

Read the first column as intent from the [requirements](../REQUIREMENTS.md),
[component proposal and bench case](../architecture-proposal.md) and
[overnight flight](../CR-001.md). The middle column identifies local artifacts
at baseline b8badb5, not host support. The last column assigns responsibility
and names gaps. A proposed surface is neither a delivered product nor a
promise that it needs its own plugin.

| Capability | Local artifact or evidence | Composition decision and remaining work |
| --- | --- | --- |
| Define a project and pin its scope | [Core](../packages/core/README.md): v1 snapshots, JSON validation, dependencies | Package the library with each consumer that needs it. No core service. Support systems, assemblies, processes and services; richer object hierarchies remain design work. |
| Engineer throughout the lifecycle | Claims and evidence in [snapshot tests](../packages/core/index.test.mjs) | Proposed project templates: need → intended use; design → alternatives and criteria; production → as-built acceptance; operation → conditions; maintenance → change and reinspection; retirement → disposition and retained history. Link each transition to its decision, not just a PR. |
| Build an assurance case | Core assumptions, limits, standards and acyclic links; Black Box decisions | Proposed case library links claims to arguments, counterevidence, objections and decisions. Cite applicable editions, institutional rules and regulatory clauses. Separate verification against specification from validation for intended use. No certification authority. Defer a case editor until the interchange is stable. |
| Configure through conversation, file or UI | Core normalizeConfiguration accepts structured fields or JSON, file as JSON text | Conversation is primary. The [terminal name editor](../integration/editor.mjs) and synthetic conversation share one validator; natural-language extraction, a Control UI editor, evidence timeline and dispute views need host integration. Display the normalized scope before action. |
| Plan and trigger independent review | [Review logic](../packages/checkride/index.mjs), [policy](../packages/checkride/policy.mjs) | Review Board owns Checkride. Manual, PR, milestone, significant-change threshold and student flags feed the same planner. Event subscriptions, depth selection and fresh host sessions require adapters; a predicate is not a subscription. |
| Collect, dispute and explain findings | [Challenge fixture](../packages/checkride/smoke.mjs), [receipt bridge](../integration/bridge.mjs) | Board seals, reveals, cross-examines, verifies and reports dissent. Preserve reasoned challenges and unresolved instructor escalation. Add authorized conversation references, not raw transcripts. Independent verifier selection and access enforcement require trusted host evidence. |
| Preserve decisions and reconstruct history | [Black Box](../packages/black-box/README.md): append, import/export, trace, replay and metrics | History plugin owns immutable events. Replaceable [providers](../packages/black-box/providers.mjs): SQLite default, memory for transient use. Additional backends need parity tests before adoption. |
| Evaluate reviewers and improve methods | [Promotion predicate](../packages/black-box/promotion.mjs) and reviewer metrics | Exclude injected findings; keep overturned originals. Recursive self-improvement (RSI): observe → propose → trial → verify → promote. The [synthetic receipt check](../packages/black-box/evidence.mjs) binds five signatures to one run, checklist, criteria and canonical actors. Eligibility remains advisory. Separate trusted evaluator and approval process; no automatic writes to policy, permissions or scoring. Defer execution pending governance. |
| Verify digital changes | [Proof flight](../packages/proof/flight.mjs), [invalidation](../packages/proof/records.mjs) | Proof owns contracts, dependencies, stale results and authorized reruns. Runner providers return observations, not authority. [Browser acceptance](../packages/proof/browser.mjs) and [visual checks](../packages/proof/visual.mjs) compare synthetic inputs. Live capture and authorization remain host responsibilities. |
| Inspect physical specimens | [Bench inspection](../packages/proof/inspection.mjs) and core configuration pins | Keep drawing revision, individual specimen, assembly configuration, conditions, units, uncertainty and decision rule distinct. Request a new observation when scope changes. Instrument and unit adapters must retain original readings and transformations. |
| Teach engineering judgment | [Challenge](../skills/iron-bird-challenge/SKILL.md) and [verification](../skills/iron-bird-verification/SKILL.md) skills | Use independently to produce a reasoned objection or verification plan. Explain method fit, assumptions, limits and what would change the conclusion. Informal work is not an enforced review. No grading. |
| Separate roles and institutional constraints | [Reviewer](../templates/reviewer.md) and [implementation](../templates/implementation.md) agent templates | Templates suggest responsibilities and tool limits. Host enforces separation. Proposed project templates add terms, milestones, evidence needs and suggested roles, never instructor overrides. |
| Extend disciplines | [Pack authoring](../packs/README.md), software, bench and external fixtures | Compose declarative packs independently; check scope and collisions. A pack supplies methods, not executable authority. Installation and distribution require separate compatibility evidence. |
| Connect external systems | [Scenario harness](../integration/scenarios.mjs), [demo](demo.md) | Optional adapters translate PRs, documents, measurements and host receipts. Keep source identifiers and original values. Synthetic playback is not a live run; real OpenClaw isolation and PantherClaw dogfood remain separate release evidence. |
| Distribute selections | [Local selector](../integration/bundle.mjs) | Pass selectBundle a JSON array of id/version pairs. Only exact synthetic catalog pins for contract 1 are compatible. No package loading, shared database or installation. Skills, templates and packs remain proposed; no extra runtime or permission grants. Defer registry, deployment and licensing decisions pending compatibility, rights review and explicit approval. |

### Implementation handoffs, not acceptance receipts

- #85–89: lifecycle, revision-pinned assembly membership, clause citations,
  reasons and limits, and reconstructable arguments belong in portable
  records. A claim graph alone cannot demonstrate a supported conclusion.
- #90–94: conversation and UI share project normalization. Board adapters
  explain depth from trigger signals, retain specialist additions outside
  fresh sessions and authorize instructor links before disclosure.
- #95–99: declare provider coverage by tested capability. Bind visual
  artifacts and independent runner receipts to input digest, contract,
  revision and environment. Missing artifacts block visual verification.
  Browser acceptance and trusted RSI evidence require separate host checks.
- #100–104: keep intended-use claims separate. Proof should ingest supplied
  analysis records with method, assumptions, inputs, provenance and limits;
  do not treat an analyst's assertion as a run. Unit adapters preserve
  source values. See [selection tests](../integration/bundle.test.mjs) and
  [inspection parity](../integration/bench-parity.test.mjs) for separate local checks.
- #105–106: deployment authorization and rights review before any Apache
  adoption are separate decisions, not consequences of passing tests.

## Independent boundaries and first operations

Start with three native plugin candidates because each has a useful operation
without a sibling. These names are proposed contracts, not discovered tools.
More providers or plugins can follow when a distinct user task, trust boundary
or release cycle warrants one.

- **iron-bird-review-board** / `iron_bird_review_plan`: accept a pinned scope
  and agent roster. Apply trusted minima and required specialists, then call
  `createCheckride` and return the plan and assignments, not completed reviews.
  With supplied evidence the Board can prepare a review packet. Without
  verified isolation it cannot attest an independent Checkride.
- **iron-bird-black-box** / `iron_bird_history_replay`: take a single-project
  event array, use `openBlackBox` with an explicit memory provider, import
  atomically, replay in append order and close. Return history, not a
  persistence guarantee. A human can also record a decision with alternatives
  and rationale without a Board.
- **iron-bird-proof** / `iron_bird_verify_contract`: take a scoped inspection
  contract and supplied observation, call `inspect`, return the interval,
  decision and reason. No Board, database or automatic measurement. A
  separate digital path can call `verifyFlight` only with authorized execution.

**Checkride is the Board's lifecycle, not a fourth owner.** Keep
`packages/checkride` as the domain library. Route a challenge to the original
finding in the same review; do not create a second roster, seal store or
disposition authority. Hold separate Checkride packaging (#82); coordinate
the challenge operation with Review Board (#83). History (#80) and Proof
(#81) can proceed independently. A standalone challenge skill remains useful
even when there is no Board to receive its output.

### Challenge handoff (proposed follow-up to planning)

Register `iron_bird_review_challenge` through the same Board entry only
when the host can supply authenticated actor context and an authorized
active-board resolver. The Board owns a private registry scoped to the
host principal's authorized workspace, projectId, checkrideId and exact
revision. Bind the snapshot digest at creation. A plan or exported packet
is not an active board. Expire handles on completion, revocation, timeout
or restart; without trusted restoration report unavailable.

Accept only projectId, checkrideId, revision, findingId and a nonblank
reason. Resolve identity and check challenge authority outside the payload.
During post-reveal examination only, call board.challenge once and return
the linked event ID. Preserve the original finding and disputed status;
no disposition, implementation or archive claim follows. Reject actor
overrides, unknown findings, wrong pins and out-of-phase requests without
mutation or peer disclosure. Test against an isolated Board with no siblings.

## Native OpenClaw contract (proposed)

Follow the official [plugin authoring guide](https://docs.openclaw.ai/plugins/building-plugins),
[manifest reference](https://docs.openclaw.ai/plugins/manifest) and
[packaging rules](https://docs.openclaw.ai/plugins/architecture-internals/packaging).
These describe host interfaces, not Iron Bird compatibility results.

1. Ship one self-contained ESM package per boundary. Its package.json
   declares `openclaw.extensions` pointing to the shipped entry, for example
   `["./dist/index.mjs"]`. Bundle the tested domain library and required
   helpers from source at build time, not a fork or a runtime path into
   another checkout. Keep the host SDK external. Test Node 24, the pinned
   SDK and each claimed host version before declaring `openclaw.compat.pluginApi`
   and `minGatewayVersion` under the same compat object. No supported range
   is established here.
2. Ship `openclaw.plugin.json` with matching plugin id, strict
   `configSchema` (reject unknown settings) and `contracts.tools` listing
   every registered tool. Discovery reads metadata without starting work.
   Default-export `definePluginEntry` from
   `openclaw/plugin-sdk/plugin-entry` via an entry such as
   `export default definePluginEntry({ id, name, description, register(api) { api.registerTool(tool) } })`.
   The local tool defines name, description, parameters and an async
   execute handler returning readable content and structured details.
   Validate arguments and results. Registration must not open writable
   stores, start sessions or run checks. Tool visibility is not authorization.
3. Separate host configuration (enabled integrations, provider selection,
   permitted storage) from portable project data. Protected instructor
   policy comes from a trusted source outside both user input and packs.
   Students may add specialists, never remove required ones. Humans direct
   work, challenge and escalate outside the agent-only board. Reviewers
   cannot implement. Students direct a separate implementer and personally
   merge. If required policy or role isolation cannot be verified, block.
4. Compose explicitly through exported records or host-authorized adapters.
   No implicit sibling imports. For each requested operation compare required
   capability, schema version and scope with the provider's trusted
   declaration and actual availability. For example, restart replay needs
   durable storage as well as appendOnly, atomicBatch and orderedReplay.
   Refuse incompatible versions or missing required capabilities before
   acting; never silently substitute memory for durability. Optional history
   may be absent for planning: return the packet and state that it was not
   archived. Do not claim a completed audit.

## Interchange and a composed review

Use `{schemaVersion:1,id,projectId,revision}` on each record. IDs are nonblank
strings. Match positive safe integers or nonblank revision strings exactly,
including type. Preserve original JSON for validation before numeric coercion.
A common envelope is not a common payload: validate each component's schema
and translate explicitly. A portable Black Box example:

```json
{"schemaVersion":1,"id":"d1","projectId":"bench","revision":"B","actor":"engineer","source":"inspection","timestamp":"2026-12-16T12:00Z","type":"decision","payload":{"text":"Remeasure S1","alternatives":["Accept nominal reading"],"rationale":"Interval overlaps the upper limit."}}
```

Keep provenance and links to the original finding, evidence and rationale.
Reject duplicate IDs, foreign projects and stale pins at the relevant import
boundary. Preserve historical revisions separately. Surface unknown,
inconclusive, disputed, stale, blocked and conditionally accepted outcomes
with reasons, outstanding conditions and missing evidence. None means pass.

**CR-001, target path.** Freeze revision 1 and its digest. Start fresh,
read-only sessions for persistent time and date specialists. Verify distinct
host receipts on that pin and denied peer access; seal both reports before
reveal. Missing receipts stop formal review. Retain dissent. The seeded
objection to +1 day is injected, not reviewer performance. The student cites
23:30 on March 14 and 06:15 on March 15; a challenge alone resolves nothing.
An independent verifier retains the local label but upholds the duration
defect: case A gives 405 instead of 225 minutes; UTC case B gives 225.
After a separately directed fix, invalidate affected results and rerun both
on revision 2 (225 each, labels +1 and same day). Missing runner means
blocked. Export linked Board events to Black Box, reopen SQLite and trace
what changed the decision. Preserve Proof outputs by contract and revision.
The [synthetic handoff](../integration/handoff.mjs) links the upheld duration
disposition (not the overturned label objection) to student direction, the
revision 2 build and a Proof rerun. The coordinator must authenticate the
trace, canonical actors, fresh IDs and digest separately. A fixture pass
cannot demonstrate live independence. No automatic merge.

**CR-002, no repository.** For 10.00 ± 0.05 mm, 10.04 ± 0.03 spans
10.01–10.07: inconclusive, not defective or passed. A fresh 10.03 ± 0.01
supports only that dimension of S1 on drawing B. Drawing C and S2 need
fresh inspection; keep B's history and unrelated current results.

## Contract tests and evidence levels

From the repository root run `npm run check` for local tests and isolated
package launches. Inspect these specific controls rather than treating a
green total as installation evidence:

- `packages/core/index.test.mjs`: round-trip and reject incompatible pins,
  cyclic dependencies and policy overrides. `packs/*.test.mjs` and
  `skills/learning.test.mjs`: composition and role boundaries.
- `packages/black-box/*.test.mjs`: compare provider behavior, restart,
  invalid batches and reviewer accounting. `packages/proof/*.test.mjs`:
  blocked runner, stale results and uncertainty boundaries.
- `packages/checkride/*.test.mjs` and `integration/*.test.mjs`: seal order,
  receipt and scenario controls. Synthetic receipts test rejection logic,
  not whether the host really enforced denial.

For each future wrapper, unpack **only** its artifact in an isolated harness
with the declared SDK. Discover the manifest, compare declared and registered
tools, invoke the first operation above and check the actual result. Repeat
with malformed input, incompatible versions, missing capabilities and denied
access. Assert no writes on rejection. Remove each optional sibling in turn;
independent results must survive, dependent claims must not. Compose the
same records and compare IDs, units, provenance and dispositions after replay.
Record package digest, host/SDK versions, command and sanitized observations.
Label harness results separately from actual host discovery, invocation,
session isolation and restart. Require the latter where claimed; never infer
them from fixtures or change a live Gateway to satisfy this document.

## Deployment authorization

**Private demo: blocked.** No deployment is authorized. A merge, passing
checks or a review recommendation cannot authorize a host change.

Before any future deployment, keep a private decision record:

- **Decision owner:** the project owner must explicitly approve the action.
  Record the dated approval reference, its expiry and the authorized operator.
  Obtain separate permission from the target administrator if different.
- **Target:** identify the exact environment, host, operation, data scope
  and permissions. Pin the source commit and artifact SHA-256.
- **Evidence:** link the matching build, acceptance results, unresolved risks,
  rollback plan and responsible operator. Separate synthetic observations
  from actual host evidence. Keep credentials out of the record.

No approval, incomplete evidence, expired or revoked permission, a different target
or a changed artifact means **blocked**. Return to the owner for a fresh decision.
Deployment permission never implies publication or a license change.

Example: all tests pass for synthetic build A on a local fixture. The owner
has not approved installing A on staging. Record **blocked** and stop before
installation. Approval for staging would not cover production.
