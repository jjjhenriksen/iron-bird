# Iron Bird contribution gates

1. File an Iron Bird demo milestone issue **before work**, including for new
   defects. State scope, owner and acceptance. Stay in your lane on a demo
   branch. This repository is public. Use synthetic data only. Keep student
   records, credentials, private transcripts and unredacted runtime identifiers
   out of issues, commits, pull requests and evidence. Public visibility
   grants no permission to merge, deploy or publish.
2. Node 24, ESM .mjs. From a clean checkout run `npm run check`; no install,
   shared database, hosted runner or credentials needed. This runs `node --test`
   and then copies each packages/<name> alone to a temporary directory for a
   standalone launch. Provide smoke.mjs exercising a real operation, or
   index.mjs for a load check. Use *.test.mjs for tests. Any failure stops
   the gate. Smoke isolation checks packaging, not sandbox security.
3. Commit frequently with issue IDs. Open a PR with a body line like
   "Related: #13" plus reproduction steps and results. Avoid auto-close.
   Run `npm run check:pr -- NUMBER` with authenticated gh read access.
   This checks local #numbers against GitHub for actual pre-existing issues;
   manually confirm scope, milestone and issue-before-implementation timing.
4. Review diff and repeat gates on the exact head against current main.
   Merge only your own green, nonconflicting Iron Bird product PRs with no
   bypasses. Verify merged main from a clean tree. Post PR, commit and test
   evidence per issue; close accepted children before parents. Report gaps.
   This does not delegate student merges or confer release authority.

Include the matching [workstream inventory](formal/ledger.md) in the assigned
scope for new, moved or removed files. Run `node formal/ledger.mjs` before review.

## The unit of review

One open leaf issue → one independently testable behavior → one revertible
PR. A leaf has no children. Parent issues track outcomes, not implementation
targets. Scope is not measured in lines. Ask: could a reviewer accept one
part and reject the other? Could one part ship or roll back independently?
If yes, split before coding. File dependencies on the issues, merge the
prerequisite first and start each follow-up from refreshed main.

Example: correct elapsed time, add the regression and update its example in
one PR. Separately change when stale measurements trigger a rerun. Do not
combine those because they share a package. Do not split tests away from
the behavior they prove. Avoid unrelated renames, formatting or refactors.

## Issues and pull requests

Use the [OpenClaw forms](https://github.com/openclaw/openclaw/tree/main/.github/ISSUE_TEMPLATE)
as adapted in .github. Prefix the title with [Feature]:, [Bug]: or [Docs Bug]:
and describe the observable outcome. Include problem, impact, owner, exclusions
and a concrete acceptance example. For bugs include minimal reproduction,
expected versus actual, revision and environment. For docs cite the exact path.
For features explain alternatives and why the proposed change fits.

Follow the [upstream PR style](https://github.com/openclaw/openclaw/blob/main/.github/pull_request_template.md).
Use feat, fix, improve, refactor, docs or chore, optional meaningful scope,
colon and a reader-facing outcome. Example: "fix: keep next-day arrival labels
when correcting flight duration". Put exactly one visible Related: #N line
in the body. Put other issue links on the issue, not the PR. No closing
keywords in titles, descriptions or commits. Use all four template sections:
what went wrong, impact and migration risk, rationale and exclusions, evidence.
Give commands, observations, remaining uncertainty and before/after proof
for visual changes. Never present a planned run as a pass.

## Review and acceptance are separate decisions

The local gate checks metadata, not semantic scope or engineering truth.
It is not a required GitHub status check. Review the diff against one acceptance
example; reject second outcomes even under one number. Inspect commit messages
and confirm the issue predates implementation. Recheck if head or base changes.
Use the reviewed head SHA when merging. No administrative override.

Post this receipt on the leaf after merge, once per criterion:

- Criterion and expected result:
- PR link, merged SHA and exact test or artifact path:
- Environment, command, observed result and negative control:
- Remaining limits and disposition:

A passing suite does not demonstrate a physical observation, a real isolated
session or a deployment. If evidence is missing, leave open or reopen with
the next check. Historical bundled PRs retain all original links; never
rewrite history to imply atomicity. Require individual evidence for each.
For a parent, list each accepted child and check the combined outcome on main.
Do not close on child count alone. The final audit closes last.
