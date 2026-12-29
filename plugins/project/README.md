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

## Check responsibility at the same revision

With either source above, optionally supply this top-level field:

```json
{
  "responsibility": {
    "projectId": "P", "snapshotId": "S", "revision": 2, "scope": "Span fit",
    "assemblies": [
      { "assemblyId": "deck", "owner": "Team A" },
      { "assemblyId": "pier", "owner": "Team B" }
    ]
  }
}
```

Check the scope and owners in the response before acting. The plan stays
outside the Core snapshot. Each assembly ID must appear only once (exact,
case-sensitive); labels must be nonblank without surrounding whitespace.
A stale revision, duplicate ID or absent owner stops preview. The caller
supplies this list; it proves neither membership nor authority. Nothing is saved.

## Inspect a saved revision

In Project, choose a synthetic UTF-8 file (up to 1 MiB) produced by
`JSON.stringify(store.readProject(projectId, id))` or `JSON.stringify(result.details)`
from an ID-based open or save. The panel accepts an optional `editToken`
of exactly 64 lowercase hexadecimal characters, then discards it without
displaying it or treating it as proof. An ordinary save without a
responsibility plan shows the project, snapshot, and revision and explicitly
reports “No responsibility plan in this file”. The file cannot establish whether
a plan exists in storage. A supplied plan must match all three pins.
Use compact JSON: reformatted or lossy input is rejected. Compare the displayed
project, snapshot and revision with your intended record. Clear removes the
preview. This checks the responsibility projection only, not the full manifest,
file origin, currency or owner authority. No database access, upload or write.
Portrait: project.webp from the website at 91843c6.

## Save and open a project

Use a private test workspace with one trusted user. Set the plugin's
`database` to the full path of a SQLite file in a private folder.
Do not share it across users. The tool does not check who owns a project.

Ask the agent to save Demo A. The agent picks stable project and snapshot
IDs. It calls `iron_bird_preview_project` with `action: save`, the IDs,
the name and version 0. Use `action: open` with both IDs and version 0
to see the latest copy. A positive version asks for an exact match.
An ID-based open or save returns `details.editToken` alongside the manifest.
To rename, send `action: save`, the new name, and the **original** IDs,
positive revision and `editToken` from the decision, even after restart.
Keep the original token with the decision. Projects with owner plans cannot be
renamed here. With no action the tool still just shows a preview.

**Updating callers:** revision alone no longer suffices. No database
migration is needed. If a token is missing or does not match, stop. Check
the trusted file with the host, reopen by ID and get a new edit decision.
Never attach fresh pins or a fresh token to an old request. A name lookup
does not supply an edit token.

The token checks continuity of the local file and this snapshot's head and
history. It does not authenticate the user, grant permission or prove the
records are genuine. An identical copy in a new file needs a new decision.
Use stable local file identities and rollback-journal mode. The check covers
changes between calls; do not replace the file during a call.

For “Open Demo A” in a fresh conversation, the host must also set
`projectIds` to a nonempty list of distinct allowed project IDs.
This limits name lookup only, not the existing ID-based operations.
Never take this list from chat or derive it from the database.

Use `{"action":"open","name":"Demo A"}` alone. A unique exact current
match returns project ID, snapshot ID and revision without writing.
Ask for clarification on duplicates. Never save by name or substitute
fresh pins for a pending edit. If stale, show what changed and ask for
a new decision before saving.

Name lookup supports a stable private SQLite file in rollback-journal
mode only. It refuses WAL before SQLite can create sidecar files.
Do not replace the file or switch journal modes during lookup. This
preflight does not protect against concurrent file or mode changes.

The header check runs in a separate Node process so closing the file
cannot release this process's SQLite locks. Name lookup fails closed
if the helper is unavailable, times out or Node permissions are enabled.

## Record an inspection on the selected copy

The host must set `inspectionBinding` for one selected project and snapshot.
Alongside `projectId`, `snapshotId`, `expectedRevision`, `scope` and
`criterion`, set `editToken` to the original ID-based open or save's
`details.editToken`. Existing bindings without this field need a new
inspection decision. No database migration is needed. Never copy a token
from chat or refresh a pending binding from a later lookup.

Use `recordInspection` with the exact current `name`, `expectedRevision`,
`criterionId` (`CR-002`) and `observation` only. The caller cannot choose
the token or verdict. The computed result and criterion commit with the new
revision only if the original store and snapshot still match inside the
write transaction. On mismatch, stop and ask the host to verify the target
before a new decision. The token checks continuity, not authority.

## What did we find on Demo A?

With the same host settings, ask in chat with the panel closed. Use
`{"action":"inspection","name":"Demo A"}`. Project reads the saved
criterion and result for the unique current snapshot and version. It
does not need the Proof plugin or a file from the user. If that version
has no inspection, report the gap rather than an older result. If the
name or version changes during lookup, ask again after checking the target.

This reports a saved measurement and expanded uncertainty, not a new
evaluation, verified criterion binding or approval. The final name check
is not a transaction across reads. The same stable-file restrictions apply.

An ID-based open reads an existing rollback-journal database without
creating files or initializing tables. If the store is unavailable or
incompatible, ask the host to check it. Explicit saves remain separate.
