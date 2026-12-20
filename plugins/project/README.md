# Iron Bird Project

*Make evidence load-bearing.*

Do confirmed fields and a saved file describe the same project? Preview both
against the same revision without writing a record.

Synthetic example · `iron_bird_preview_project`

## Use and limits

Node 24: run `node plugins/project/build.mjs /path/to/new-directory`.
The output is the private plugin package. Only the host SDK is external.
Run `node --test plugins/project/preview.test.mjs` for an isolated SDK stub,
not a live install or a check of the host's permissions.

Call `iron_bird_preview_project` with synthetic pins
`{"projectId":"P","snapshotId":"S","revision":2,"preset":"civil"}`.
Supply exactly one source:

- `fields`: `{"schemaVersion":1,"projectId":"P","id":"S","revision":2,"name":"Span"}`
  with top-level `confirmed: true` after the user confirms these values.
- `fileJson`: that object's original JSON text, supplied by the caller, not a path.

Both preview the same Core snapshot. Changing the pin to 3 or "2" rejects it.
Use civil, education or lifecycle (default). Suggestions stay separate from
records and grant no authority. Confirmation is caller asserted, not identity
verification. No Git, writes, migration, or sign-off. Share only disclosed data.
