# Iron Bird contribution gates

1. File an Iron Bird demo milestone issue **before work**, including for new
   defects. State scope, owner and acceptance. Stay in your lane on a demo
   branch. Use synthetic data only; keep the repository private.
2. Node 24, ESM .mjs. From a clean checkout run `npm run check`; no install,
   shared database, hosted runner or credentials needed. This runs `node --test`
   and then copies each packages/<name> alone to a temporary directory for a
   standalone launch. Provide smoke.mjs exercising a real operation, or
   index.mjs for a load check. Use *.test.mjs for tests. Any failure stops
   the gate. Smoke isolation checks packaging, not sandbox security.
3. Commit frequently with issue IDs. Open a PR with a body line like
   "Refs #1, #13" plus reproduction steps and results. Avoid auto-close.
   Run `npm run check:pr -- NUMBER` with authenticated gh read access.
   This checks local #numbers against GitHub for actual pre-existing issues;
   manually confirm scope, milestone and issue-before-implementation timing.
4. Review diff and repeat gates on the exact head against current main.
   Merge only your own green, nonconflicting Iron Bird product PRs with no
   bypasses. Verify merged main from a clean tree. Post PR, commit and test
   evidence per issue; close accepted children before parents. Report gaps.
   This does not delegate student merges or confer release authority.
