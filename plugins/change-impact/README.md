# Iron Bird Change Impact

*Make evidence load-bearing.*

The glue changed. Which signoffs need another look? Follow the links from
the adhesive to the load test without invalidating the scale calibration.

Synthetic example · `iron_bird_preview_change_impact`

From the repository root on Node.js 24, run
`node --test plugins/change-impact/impact.test.mjs`. This checks a local fixture, not a live host.

## Use and limits

Build with `node plugins/change-impact/build.mjs NEW_DIRECTORY`. The private
artifact includes Proof's records module. No other Iron Bird plugin is needed.

Supply `iron_bird_preview_change_impact` with a synthetic projectId, component
{id, revision}, nextRevision and records. Each record needs projectId, unique
id, revision, kind (requirement, test or approval), status, reason and
dependencies (project-local id/revision pairs). Supply every intermediate link.
Unlisted dependencies are external leaves; omitted links cannot be inferred.

Example: in `impact.test.mjs`, adhesive A → B makes strength, load and signoff
stale. Scale calibration keeps its original status. Each affected row names
one cause. The preview uses Proof invalidation for direct pins and follows
dependent records once each. As in formal/Disposition.md, stale cannot
authorize acceptance. Unchanged means unaffected by this delta, not verified.
Inspect links and request rechecks; nothing is written, approved or run.

### Reopen a synthetic change beside chat

Choose a UTF-8 file containing compact JSON.stringify output of the tool input
(up to 1 MiB and 500 records). Reopen the same file to recompute after restart.
Revision types matter: 1 and "1" are distinct. This local preview follows only
supplied links. Missing external links are not checked. Unchanged does not mean
approved. No database write, rerun, upload or file authentication occurs.
Clear or switch sessions to discard the view.
