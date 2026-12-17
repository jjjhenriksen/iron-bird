# Forced interruption of one SQLite project batch

From the repository root at the PR head, record the revision and runtime:

    git rev-parse HEAD
    node -p '[process.version, process.platform, process.arch, process.versions.sqlite]'
    node --test packages/black-box/forced-interruption.test.mjs

Qualification on provider revision faa69cec5c03223754bf0c4d9818930b69a3fa00
(Node 24.22.1, Darwin arm64, SQLite 3.53.4): three checks passed.
Each uses a separate disposable file and synthetic project rows.

- After the writer saw its own first insert inside the open batch, it sent
  itself SIGKILL. A fresh process read exactly [prior].
- Immediately after commit returned, the same signal left exactly
  [prior, first, second] for a fresh process.
- Negative control: intentionally committing [prior, first] produced a
  readable but incomplete project. The same state checker rejected it.

The parent requires both the boundary marker and actual signal termination.
Treat missing Node 24 SQLite support, temporary storage, child execution or
SIGKILL support as blocked, not a pass. This exercises the real provider,
not a power cut, disk fault, interruption inside COMMIT or host recovery.
