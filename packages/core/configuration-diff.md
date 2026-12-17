# Compare pinned configurations

Call `diffConfiguration(designs, baseline, candidate)` from configuration-diff.mjs
with one [openDesigns history](design-fork.md) and two exact
`{projectId, id, revision}` pins. Each design's text is JSON, for example:

    {"components":[{"id":"fastener","revision":1},{"id":"sensor","revision":"S1"}]}

Use unique case-sensitive IDs without surrounding whitespace and nonblank
string or positive safe integer revisions. Numeric 1 differs from string "1".
An empty list means no components; a missing list, duplicate ID, invalid
revision or unknown pin fails rather than implying no change.

The result includes both pins and changes sorted by ID. Each entry has
`id`, `kind` (added, removed or changed), `before` and `after`; null means
absent. Ordering and other metadata are ignored. No history is written.

Run `node --test packages/core/configuration-diff.test.mjs` on Node 24.
The synthetic A1 vs B2 comparison after later edits and reopening reports
fastener 1 → 2 and sensor S1 → absent. Reordering alone reports nothing.
This compares declared revisions, not component contents, authenticity,
physical installation or approval status.
