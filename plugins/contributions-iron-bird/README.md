# Contributions: Iron Bird

An optional, read-only OpenClaw plugin for exporting GitHub PR review and
check-run receipts from an opted-in Iron Bird repository. It reads with
authenticated `gh` and does not write to GitHub or adjudicate outcomes.
This first adapter reads GitHub-backed receipts, not Iron Bird's internal
artifact stores or Review Board database.

In the adapter config, set `repository` (GitHub owner/repo), `number`
(PR number), and `output` (absolute file path in an operator-private directory).
Run `openclaw contributions-iron-bird refresh`. Add the same path to
Contributions' `evidenceFeeds` configuration. In Contributions, sync the session
commits, reconcile the same PR, and refresh the panel. The source revision
must match and at least one exact session commit must match the PR.

The adapter atomically replaces the feed with metadata only: no reviews'
bodies, transcript text, credentials, or attribution. A PR head change or
feed older than 24 hours requires refresh. Authorize access to both plugins
and the shared path before enabling. No automatic refresh is installed.
