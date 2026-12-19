# Iron Bird architecture

Iron Bird plugins exchange versioned records, not permissions. A caller chooses
which tools to use. No central plugin or shared database is required.
The map shows one synthetic handoff and six independent capabilities, not a
deployment or a required sequence. [Open the full-size map](map.svg).

![Project passes a design pin through an explicit adapter to Requirements. Other tools remain independent. Full description follows.](map.svg)

## Follow a synthetic pump record

1. **Project** previews supplied JSON or confirmed fields. In the
   [pump fixture](../../integration/project-requirements-717.test.mjs),
   the project is `pump`, the snapshot is `baseline` and the revision is the number `3`.
2. **The caller** supplies both tools to [traceProject](../../integration/project-requirements-717.mjs).
   The adapter forwards only the snapshot's schema version, project ID, snapshot
   ID and revision as the design pin. It keeps the answer, requirement and
   evidence separate. It never rewrites their project IDs to make them match.
3. **Requirements** traces answer A at revision 1 to requirement R at revision 2:
   start within 200 ms when cold. Supplied passing evidence E at revision 4
   matches this requirement, method and design, so the row reads **verified**.
   This describes the supplied records. No pump ran.

Change just the design revision to the string `"3"` and the evidence is
**stale**. Remove the evidence and the matching design is **untested**.
Preview project `other` instead: Project accepts that preview, but Requirements
rejects the foreign design even with no evidence.

## Independent tools, not downstream steps

- [Risk](../../plugins/risk/) traces a failure mode through effects, hazards
  and mitigations to evidence. A link does not settle residual risk.
- [Test Stand](../../plugins/test-stand/) matches plans to supplied observations.
  A recorded reading can be adverse. A hold or missing observation means not run.
- [Proof](../../packages/proof/) checks evidence against its scope and marks
  affected results stale when dependencies change.
- [Review Board](../../plugins/review-board/) owns Checkride. Before reveal,
  show counts only. After reveal, show findings and dissent together.
  Reviewers recommend; students direct fixes and merge their own work.
- [Black Box](../../plugins/black-box/) replays history. Keep original events
  distinct from amendments and replay. Replay is not a fresh observation.
- [Continuous Improvement](../../plugins/continuous-improvement/) compares
  reviewer trials. A comparison cannot promote policy.

## Where authority stays

The host controls access. A record cannot grant a tool permission to run,
approve a release or submit work. The [architecture inventory](../plugin-architecture.md)
separates local capabilities from host responsibilities. The
[registry](../../plugins/registry.json) lists discovery entries, not live installations.

From the repository root, run `node --test integration/project-requirements-717.test.mjs`
with Node 24 to reproduce the handoff with an SDK stub.
