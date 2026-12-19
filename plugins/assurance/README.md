# Iron Bird Assurance

*Make evidence load-bearing.*

Does decision D still have evidence behind it? Compare the cited revision
with the objection before relying on the case.

Synthetic example · `iron_bird_inspect_case`

From the repository root on Node.js 24, run
`node --test plugins/assurance/case.test.mjs`. This checks a local fixture, not a live host.

## Use and limits

Build with Node 24: node plugins/assurance/build.mjs /path/to/new-directory.
Only the host plugin SDK is external. No Review Board or service is needed.

Ask to inspect decision D revision 1 in project P, snapshot S revision 1.
Supply the Core v1 manifest as snapshot, plus projectId, snapshotId,
snapshotRevision, decisionId and decisionRevision to iron_bird_inspect_case.
Use only records already cleared for disclosure. Output includes supplied
record text, not instructions or authenticated provenance.

Read the newest decision first. Compare each premise with its objection.
An absent direct citation gives a diagnostic, not a validated case. Stale
references or invalid history fail Core validation. No write, approval,
certification or physical check. See case.test.mjs for a synthetic SDK fixture.
