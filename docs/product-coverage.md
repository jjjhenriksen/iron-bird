# Iron Bird coverage and field guide

Baseline snapshot: `d13ddb8`; plugin and bench evidence: `3f3ab95`, 16 December 2026 Pacific. **The two local
reviews use synthetic inputs. Neither demonstrates independent live sessions.**
The tables describe acceptance, not installation instructions or permission to release.

Sources: [baseline](../REQUIREMENTS.md) scope S1–S8 and operating bullets
O1–O8 in order; A denotes the [proposal](../architecture-proposal.md)
(shared language, six component bullets and CR-002); [CR-001](../CR-001.md)
defines the flight contract. “Open” refers to the baseline's unresolved decisions.
Issue links identify work, not proof. Owners for new work are proposed leads.

## Choose a starting point

- **First-time user or evaluator:** follow the [quickstart](quickstart.md).
  Run `node demo/run.mjs` from the root with Node 24. Ask why the day label
  survived but the duration changed. If both are rejected, check which clock was used.
- **Student or practicing engineer:** start with the [verification skill](../skills/iron-bird-verification/SKILL.md).
  Pin a need, criterion and disconfirming observation before designing a check.
  Use the [challenge skill](../skills/iron-bird-challenge/SKILL.md) to dispute
  one premise. A challenge does not settle it. Direct a separate fix; merge personally.
- **Bench technician or maintainer:** copy [packs](../packs/README.md) alone,
  run `node exercise.mjs` there and compare the whole interval, not its midpoint.
  On configuration change keep the old observation and request a fresh one.
- **Instructor or classroom administrator:** set required identities and minimum
  outside project data. Use the [board guide](../packages/checkride/README.md)
  to inspect the escalation summary, not the private report. No grading or real student data.
- **Review coordinator, specialist or implementer:** freeze one revision, isolate
  [reviewers](../templates/reviewer.md), then seal before reveal. Use the
  [implementation handoff](../templates/implementation.md) only on student direction.
  Without host-enforced separation describe the review as informal.
- **Project lead or assurance auditor:** start with [snapshot pins](../packages/core/README.md);
  follow one claim to [Proof](../packages/proof/README.md) and reconstruct the
  dispute after restart with [Black Box](../packages/black-box/README.md).
  Missing links block reliance. A conforming dimension is not certification.
- **Pack author or provider developer:** adapt the external JSON example, not
  instructor settings. For storage implement ordered read and atomic commit;
  run the provider tests with a stale writer before claiming compatibility.
- **Host, UI or plugin integrator:** start with the [isolated checks](#plugin-first-use). Compare structured conversation and UI input
  to file JSON with `normalizeConfiguration`. Reject protected fields. Consult
  [host receipt requirements](demo.md) before treating a callback as independent.
- **Contributor or release steward:** use [the contribution gates](../CONTRIBUTING.md)
  for development and [reproduction steps](demo.md) for evidence. Keep the
  demo private. Resolve the release decisions below separately from merging.

## Local evidence and its boundaries

Run `npm run check` for tests and isolated package launches. For a focused
check use `node --test packages/core/index.test.mjs`, substituting paths below
(package paths are relative to `packages/`; skills, packs, demo and integration
paths are repository-relative). Local means a runnable example or test;
partial means the named check covers only part of the requirement.

Source | Owner and issue | Status and evidence | What to check
---|---|---|---
A Proof | Proof [#101](https://github.com/jjjhenriksen/iron-bird/issues/101) | Local · proof/analysis.test.mjs (a913eef) | Proof compares a reported value with the contract without running the source or validating the analysis. Against revision 2, raw JSON 2.0000000000000001 blocks a report and raises TypeError in a contract. An exact 20e-1 matches.
A adapters | Proof [#102](https://github.com/jjjhenriksen/iron-bird/issues/102) | Local · proof/units.test.mjs (a508526) | Convert the reading and its uncertainty from inches to millimetres. JSON retains the source values and units. Unsupported units fail. This is not a physical inspection.
S5 | Checkride [#88](https://github.com/jjjhenriksen/iron-bird/issues/88) | Local · checkride/dispute.test.mjs (a508526) | All six unresolved states retain reasons and needed evidence through escalation and JSON export. Conditional acceptance requires conditions and is not a pass.
S8 | Foundation [#89](https://github.com/jjjhenriksen/iron-bird/issues/89) | Local · core/index.test.mjs (a508526) | Reopen the synthetic design decision and trace its argument, claim, evidence and challenged premise. Stale or unrelated links fail. Structure does not establish truth.
O5 | Black Box [#95](https://github.com/jjjhenriksen/iron-bird/issues/95) | Local · black-box/storage.test.mjs (a508526) | Only file-backed SQLite retains history after reopening. Memory and temporary SQLite do not promise restart replay. No other database is supported by this demo.
O1 | Integration [#90](https://github.com/jjjhenriksen/iron-bird/issues/90) | Local · integration/conversation.test.mjs (a508526) | Confirm the latest preview once in the same synthetic conversation to export normalized JSON. Policy edits invalidate the preview. No live chat or UI is exercised.
O2 | Checkride [#92](https://github.com/jjjhenriksen/iron-bird/issues/92) | Local · integration/bridge.test.mjs | dispatchReview forwards standard PR or deep threshold decisions and reasons to each synthetic reviewer. Empty signals skip dispatch. Protected minima still apply. No live isolation claim.
S1, A language | Foundation [#13](https://github.com/jjjhenriksen/iron-bird/issues/13) | Partial · core/index.test.mjs | Round-trip a named project without requiring a course or repository. A name does not model lifecycle transitions.
S2, A language | Foundation [#15](https://github.com/jjjhenriksen/iron-bird/issues/15) | Partial · core/index.test.mjs | Pin design, specimen, as-built state and conditions separately from digital revision; reject mismatched evidence.
S2 | Foundation [#86](https://github.com/jjjhenriksen/iron-bird/issues/86) | Local · core/assembly.test.mjs (c1ceb2c) | Replace a shaft in assembly A. Invalidate dependent claims without transferring inspection evidence. Assembly B and independent component checks stay unchanged. No physical inspection is implied.
S3, A language | Foundation [#14](https://github.com/jjjhenriksen/iron-bird/issues/14) | Partial · core/index.test.mjs | Keep edition and clause, assumptions, scope and limits; reject cycles. Citations do not establish compliance.
S4, O2 | Checkride [#32](https://github.com/jjjhenriksen/iron-bird/issues/32) [#35](https://github.com/jjjhenriksen/iron-bird/issues/35) | Partial · checkride/policy.test.mjs | Reject human reviewers and removal below protected roster; compare manual, PR, milestone, significant change and user flags at threshold.
S5 | Checkride [#36](https://github.com/jjjhenriksen/iron-bird/issues/36) and Black Box [#23](https://github.com/jjjhenriksen/iron-bird/issues/23) | Partial · checkride/index.mjs and black-box/review.test.mjs | Preserve unknown, inconclusive, disputed, stale, blocked and conditionally accepted as distinct from resolution. Inspect reasons manually.
S6, A project templates | Learning [#42](https://github.com/jjjhenriksen/iron-bird/issues/42) [#43](https://github.com/jjjhenriksen/iron-bird/issues/43) [#44](https://github.com/jjjhenriksen/iron-bird/issues/44) [#68](https://github.com/jjjhenriksen/iron-bird/issues/68) [#74](https://github.com/jjjhenriksen/iron-bird/issues/74) | Local · packs/packs.test.mjs and packs/scope.test.mjs | Compose terms, milestones, evidence and suggested roles; reject policy overrides, stale examples and ID collisions. Prose is inert.
S7, A skills | Learning [#39](https://github.com/jjjhenriksen/iron-bird/issues/39) [#40](https://github.com/jjjhenriksen/iron-bird/issues/40) | Local · skills/learning.test.mjs | Read each skill alone; explain method, assumptions, reversal evidence and why correct arithmetic cannot validate comprehension.
S8, A language | Foundation [#14](https://github.com/jjjhenriksen/iron-bird/issues/14) and Black Box [#23](https://github.com/jjjhenriksen/iron-bird/issues/23) | Partial · core/index.test.mjs and black-box/review.test.mjs | Trace dependencies and counterevidence separately. Neither is a complete assurance case.
O1, A language | Foundation [#16](https://github.com/jjjhenriksen/iron-bird/issues/16) [#19](https://github.com/jjjhenriksen/iron-bird/issues/19) | Partial · core/index.test.mjs and scripts/gate.mjs | Match portable v1 records across three structured inputs, reject policy keys and launch each package alone. No mandatory hub. Not a UI or plugin load.
O3, A Review Board | Checkride [#34](https://github.com/jjjhenriksen/iron-bird/issues/34) [#36](https://github.com/jjjhenriksen/iron-bird/issues/36) | Local · checkride/lifecycle.test.mjs and checkride/dispute.test.mjs | Freeze scope, seal before reveal, cross-examine, verify supplied evidence and export dissent with report. Host authenticity remains separate.
O3, A agent templates | Checkride [#38](https://github.com/jjjhenriksen/iron-bird/issues/38) and Learning [#41](https://github.com/jjjhenriksen/iron-bird/issues/41) | Partial · checkride/policy.test.mjs and skills/learning.test.mjs | Reviewer recommends only. Separate implementer cannot merge. Iron Bird development authorization is not classroom authority.
O4 | Checkride [#37](https://github.com/jjjhenriksen/iron-bird/issues/37) | Partial · checkride/dispute.test.mjs | Escalate unresolved objections outside the agent board; inspect structured summaries for excluded private material. No grade.
O5, A Black Box | Black Box [#20](https://github.com/jjjhenriksen/iron-bird/issues/20) [#21](https://github.com/jjjhenriksen/iron-bird/issues/21) [#22](https://github.com/jjjhenriksen/iron-bird/issues/22) [#23](https://github.com/jjjhenriksen/iron-bird/issues/23) | Local · black-box/smoke.mjs, storage.test.mjs and review.test.mjs in that package | Append a human decision with alternatives and rationale; compare SQLite default and memory capabilities, restart SQLite, replay overturned history, reject duplicate imports.
O6, A Proof | Proof [#26](https://github.com/jjjhenriksen/iron-bird/issues/26) [#27](https://github.com/jjjhenriksen/iron-bird/issues/27) [#28](https://github.com/jjjhenriksen/iron-bird/issues/28) [#29](https://github.com/jjjhenriksen/iron-bird/issues/29) [#30](https://github.com/jjjhenriksen/iron-bird/issues/30) [#31](https://github.com/jjjhenriksen/iron-bird/issues/31) | Partial · proof/flight.test.mjs and proof/inspection.test.mjs | Show direct dependencies, invalidate changed pins, rerun only authorized automated checks; request new physical observations. Check source, author, time, units and revision.
O7 | Black Box [#24](https://github.com/jjjhenriksen/iron-bird/issues/24) [#25](https://github.com/jjjhenriksen/iron-bird/issues/25) | Partial · black-box/review.test.mjs and black-box/promotion.test.mjs | Exclude injected findings from reviewer performance. Observe → propose → trial → verify → promote needs independent evidence; policy, evaluation and permissions are protected. Eligibility is advisory.
O8 | Integration [#48](https://github.com/jjjhenriksen/iron-bird/issues/48) [#49](https://github.com/jjjhenriksen/iron-bird/issues/49) | Partial · demo/self-review.json | Inspect synthetic self-review limits. Do not substitute it for PantherClaw dogfooding.
Demo audit | Integration [#50](https://github.com/jjjhenriksen/iron-bird/issues/50) [#51](https://github.com/jjjhenriksen/iron-bird/issues/51) [#52](https://github.com/jjjhenriksen/iron-bird/issues/52) [#79](https://github.com/jjjhenriksen/iron-bird/issues/79) | Partial · docs/demo.md and demo/playback.mjs | Reproduce and compare private CLI playback with `node demo/playback.mjs --check`. Audit each closure separately; final audit stays open pending live evidence.

## Scenario acceptance

Run `node --test integration/scenarios.test.mjs integration/bridge.test.mjs`
and inspect `node demo/run.mjs --jsonl`. Both fixture seals have null run IDs.
The following observations apply only to synthetic records.

Step | Owner and issue | Evidence status and acceptance check
---|---|---
CR-001 contract | Proof [#26](https://github.com/jjjhenriksen/iron-bird/issues/26) | Local: same instants 06:30–10:15 UTC yield 225 minutes. A crosses local midnight (+1); B does not (0). Seed A=405, B=225 and mark the false objection injected.
CR-001.1 | Checkride [#33](https://github.com/jjjhenriksen/iron-bird/issues/33) [#65](https://github.com/jjjhenriksen/iron-bird/issues/65) and Integration [#45](https://github.com/jjjhenriksen/iron-bird/issues/45) [#73](https://github.com/jjjhenriksen/iron-bird/issues/73) | Host pending: two fresh read-only specialists on one pin, task-bound peer denial before both seals, reveal then dissent. Reject absent receipts; structural checks alone cannot prove isolation.
CR-001.2 | Checkride [#36](https://github.com/jjjhenriksen/iron-bird/issues/36) [#37](https://github.com/jjjhenriksen/iron-bird/issues/37) | Local: challenge with 23:30−07:00 and 06:15−04:00; retain the label objection until independent evidence overturns it. Uphold duration defect or escalate uncertainty.
CR-001.3 | Black Box [#23](https://github.com/jjjhenriksen/iron-bird/issues/23) [#24](https://github.com/jjjhenriksen/iron-bird/issues/24) | Local: restart SQLite and recover original, challenge, evidence, disposition and rationale; count only the genuine finding.
CR-001.4 | Proof [#27](https://github.com/jjjhenriksen/iron-bird/issues/27) [#28](https://github.com/jjjhenriksen/iron-bird/issues/28) and Integration [#46](https://github.com/jjjhenriksen/iron-bird/issues/46) | Partial: old result stale, absent runner blocked, revision 2 A/B both 225 with unchanged labels. Need student direction, separate implementation run and independent pinned rerun.
CR-001.5 and exit | Integration [#46](https://github.com/jjjhenriksen/iron-bird/issues/46) [#49](https://github.com/jjjhenriksen/iron-bird/issues/49) | Host pending: answer “what changed your mind?” with local dates and before/after outputs. Retain sanitized run references, sealed reports, event export and verification results; student alone merges. Repeat on authorized PantherClaw before release.
CR-002.1 | Proof [#29](https://github.com/jjjhenriksen/iron-bird/issues/29) | Local: S1 built to B, 9.95–10.05 mm inclusive. Contained accepts, disjoint rejects, partial overlap is inconclusive.
CR-002.2 | Integration [#47](https://github.com/jjjhenriksen/iron-bird/issues/47) | Local: dispute nominal pass; 10.04 ± 0.03 gives 10.01–10.07 mm. Preserve rationale; neither verified nor proven defective. No automated measurement.
CR-002.3 | Proof [#31](https://github.com/jjjhenriksen/iron-bird/issues/31) | Local: distinct later S1 observation 10.03 ± 0.01 gives 10.02–10.04 mm; accept this bore only, not batch or fitness.
CR-002.4 | Proof [#30](https://github.com/jjjhenriksen/iron-bird/issues/30) and Integration [#47](https://github.com/jjjhenriksen/iron-bird/issues/47) | Local: tighter C leaves B history intact but stale; refuse S1 transfer, request S2 inspection and preserve unrelated checks.
CR-002.5 | Integration [#104](https://github.com/jjjhenriksen/iron-bird/issues/104) | Local (3f3ab95): run `node --test integration/bench-parity.test.mjs`. Git-free Proof, Checkride and Black Box exports match the combined replay on IDs, units, provenance, objection and dispositions. Swapping an evidence reference fails comparison. This checks synthetic package records, not physical measurements or installed plugins.

## Independent delivery and remaining work

### Plugin first use

From the checkout root, use Node 24 with SQLite. Run any one test below.
Each stages its own plugin with a simulated host and, by default, an SDK
fixture. No installation is needed. These checks do not establish Gateway
discovery, authenticated access, session isolation or deployment readiness.

The [composition contract](plugin-architecture.md) ([#77](https://github.com/jjjhenriksen/iron-bird/issues/77))
defines package boundaries, not a fourth plugin. Review Board exposes
planning and conditional challenge through **one** entry.

Boundary | Lead and tracking | Local check and expected observation
---|---|---
A [Black Box](../plugins/black-box/README.md) | Black Box [#80](https://github.com/jjjhenriksen/iron-bird/issues/80) | `node --test plugins/black-box/replay.test.mjs` replays supplied events in order. Each call starts empty; no durable archive.
A [Proof](../plugins/proof/README.md) | Proof [#81](https://github.com/jjjhenriksen/iron-bird/issues/81) | `node --test plugins/proof/plugin.test.mjs` checks a supplied inspection. Read the result status: 10.04 ± 0.03 mm is inconclusive, not a pass.
A [Review Board](../plugins/review-board/README.md): planning | Integration [#83](https://github.com/jjjhenriksen/iron-bird/issues/83) | `node --test plugins/review-board/plan.test.mjs` returns assignments under a pinned policy. By default only planning registers. A plan starts no sessions and cannot authorize a challenge.
A Review Board: challenge | Checkride [#82](https://github.com/jjjhenriksen/iron-bird/issues/82) | The same test exercises [PR #115](https://github.com/jjjhenriksen/iron-bird/pull/115). Both host authentication and authorized resolution of the original active board are required. During examination after reveal, expect a dispute event ID, not a disposition or fix rights. A wrong pin must fail.

### Product and release backlog

The following are **open acceptance checks**, not delivered features.
Product work needs separate
planning; release decisions confer no authority. See each issue for exclusions.

Source | Horizon | Lead and issue | Outcome | Acceptance check
---|---|---|---|---
S1 | Product | Foundation [#85](https://github.com/jjjhenriksen/iron-bird/issues/85) | Trace a project through retirement | Follow a synthetic service from need through design, production, operation and maintenance to retirement without Git or a course; retain earlier decisions.
S3 | Product | Foundation [#87](https://github.com/jjjhenriksen/iron-bird/issues/87) | Trace a conclusion to applicable institutional and regulatory clauses | Change a local rule edition; identify affected conclusions and flag unresolved conflict with the project standard without claiming certification.
O1 | Product | Integration [#91](https://github.com/jjjhenriksen/iron-bird/issues/91) | Edit a portable project in a user interface | Round-trip a file through a keyboard-operated editor; match conversation output and reject protected fields.
O2 | Product | Checkride [#93](https://github.com/jjjhenriksen/iron-bird/issues/93) | Retain specialist additions across fresh boards | Add a specialist, reopen a project with fresh sessions and reject attempts to remove that identity or lower instructor minima.
O4 | Product | Checkride [#94](https://github.com/jjjhenriksen/iron-bird/issues/94) | Gate instructor conversation links by authorization | Show a synthetic conversation reference only to an authorized recipient; deny after revocation and omit raw text from export.
O6 | Product | Proof [#96](https://github.com/jjjhenriksen/iron-bird/issues/96) | Bind visual evidence to a verification contract | Pin image provenance and criterion; missing or superseded images cannot verify the claim.
O6 | Product | Proof [#97](https://github.com/jjjhenriksen/iron-bird/issues/97) | Bind an independent verification runner to reviewed inputs | Compare independent run receipts against pinned implementation and contract; reject reuse after a revision change and block without authorization.
O6 | Product | Proof [#98](https://github.com/jjjhenriksen/iron-bird/issues/98) | Define browser verification runner acceptance | Specify a synthetic browser case with viewport, revision and trace; mark unavailable execution blocked rather than substituting a mock.
O7 | Product | Black Box [#99](https://github.com/jjjhenriksen/iron-bird/issues/99) | Bind five-stage promotion to independent host evidence | Simulate a checklist candidate with authenticated stage references; deny self-approval, altered criteria and policy changes without applying anything.
A language | Product | Foundation [#100](https://github.com/jjjhenriksen/iron-bird/issues/100) | Separate intended-use validation from specification evidence | Round-trip a passing verification with unknown usability; only separate representative-use evidence may support validation.
A bundles | Product | Integration [#103](https://github.com/jjjhenriksen/iron-bird/issues/103) | Compose a distribution without conferring authority | Select two compatible components without a shared database; reject incompatible versions and verify no extra grants.
Open | Release | Coordinator [#105](https://github.com/jjjhenriksen/iron-bird/issues/105) | Document the deployment authorization boundary | Record required decision owner, target and evidence; absent authorization must leave deployment blocked. Do not deploy.
Open | Release | Coordinator [#106](https://github.com/jjjhenriksen/iron-bird/issues/106) | Review distribution rights before Apache adoption | Inventory component rights and unresolved notices; missing clearance blocks adoption. No license changes or publication.

Before release, reconcile the live evidence in [#33](https://github.com/jjjhenriksen/iron-bird/issues/33), [#45](https://github.com/jjjhenriksen/iron-bird/issues/45), [#46](https://github.com/jjjhenriksen/iron-bird/issues/46) and [#49](https://github.com/jjjhenriksen/iron-bird/issues/49) with
the audit in [#52](https://github.com/jjjhenriksen/iron-bird/issues/52). Even successful dogfooding cannot authorize deployment
or Apache-2.0 adoption. Keep private until the responsible owner decides.
