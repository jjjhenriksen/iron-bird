# Local clean checkout qualification

From the repository root at a reviewed commit, run
`node scripts/clean-runner.mjs` on macOS or Linux with Git, Node 24,
npm, writable worktree metadata and temporary storage. Only committed
HEAD is tested. Record the printed commit, platform and versions.

A detached worktree runs the README's `npm run check` without an install,
with empty home, cache and temporary directories, offline npm and global
Node search paths disabled. Expect all four standalone launches and an
explicit missing flight.mjs failure from a separate incomplete Proof copy.
Nonzero exit or incomplete output blocks qualification. This uses local
system tools and synthetic fixtures, not a fresh OS, network sandbox,
installed Gateway or evidence of host isolation.
