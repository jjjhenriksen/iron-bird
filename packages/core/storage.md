# Replaceable project heads

Use memoryStore() or sqliteStore(privateFile) from storage.mjs on Node 24.
Both synchronous adapters expose read(projectId, id), write(manifest, expected)
and close(). A read returns a detached latest Core manifest or null. Pass 0
to create revision 1; thereafter pass the last read revision and supply its
successor. Only the head needs numeric safe-integer revisions. A successful
write returns the revision. On Stale revision, reread and reconcile explicitly.
Do not retry blindly. Validation, locking and I/O errors are not stale edits.

SQLite commits the conditional head write and one project event in the same
transaction. Use store.events(projectId) to read detached { sequence, manifest }
entries in commit order across snapshot IDs. Sequence is database-wide, not
a revision: gaps between entries are normal. Empty history returns [].
Older heads remain readable; only writes through this version create events.
Do not infer a complete past from an upgraded database or mix old writers.
History retains full snapshots and reads the whole project into memory.
Use private files for bounded offline projects. The memory adapter remains
head-only. Neither adapter supplies authorization or multi-project transactions.

Run node --test packages/core/storage.test.mjs on Node 24 for synthetic
conformance, process restart, stale edits and event failure rollback.

## SQLite: retain a Project preview with its revision

After separately deciding to save, pass the preview fields explicitly:
`store.write(details.snapshot, expected, details.responsibility)`. The plan
must match projectId, snapshotId and numeric revision exactly. Provide a
nonblank scope and a nonempty assemblies list of unique assemblyId values
with owner labels. No surrounding whitespace or extra fields. These are
caller-supplied descriptions, not identity, approval or access rights.

`store.readProject(projectId, id)` returns null or a detached { manifest }
with optional responsibility. Events include the same optional field.
A revision without a plan does not inherit one. Existing read() still
returns only the manifest. SQLite adds an initially empty companion table;
no backfill. The head, event and plan commit or roll back together. Memory
rejects plans. Preview alone never writes.

## SQLite: save one criterion and Proof result at a snapshot revision

Use `store.write(snapshot, expected, responsibility, { criterion, proof })`
(pass undefined for no responsibility). Supply JSON records: a v1 Requirements
criterion with quantity, condition, unit, method, comparator and numeric limit,
and a v1 Proof result including its contract. All three must share the snapshot
project and numeric revision. The criterion ID is the contract ID; the Proof
result has its own ID. Contract revision must match too. This checks identity
and basic shape, not semantic equivalence, provenance or the calculation.

`store.readPair(projectId, snapshotId, revision, criterionId)` returns the detached
pair or null for an absent pin, never a newer substitute. SQLite adds an empty
companion table. One JSON payload per paired event commits with the new head,
event and optional plan. No backfill, inheritance, or change to event shape.
Memory rejects pairs. No chat or panel is wired by this storage operation.

## Find a saved project by name

The trusted host calls `sqliteNameLookup(privateFile, allowedProjectIds)`.
Use an existing private file and a nonempty list of project IDs the user
may read. Never take either from chat. Pass only the returned function to
the caller. Make a new one when access changes. Core copies the list; it
does not check who the user is or revoke old functions.

Call `lookup('Demo A')` with the exact current name. Case and spaces count.
A single match returns `{ projectId, snapshotId, revision }`. No match gives
`null`. On `{ status: 'ambiguous' }`, ask for a clearer name. Do not guess.
Blank names, bad scope, missing files and invalid heads raise errors.
Each call reads current heads in one read-only query. It does not create
tables, search old names or grant write access. Check the revision again
when opening the project; it may have changed.

## Read an exact pair without knowing its criterion ID

The host supplies an existing private SQLite file and a nonempty list of
authorized project IDs to `sqlitePairLookup(file, projectIds)`. Neither input
comes from chat. Pass only the returned function onward and replace it when
access changes. Call `lookup(projectId, snapshotId, revision)` with a positive
integer revision. An out-of-scope project or absent exact pair returns null.
Invalid pins, malformed records and unavailable storage raise errors. The
linked event checks identity only; there is no search for an earlier pair.
Use `readPair` when a particular criterion ID must match.

Requires a stable regular file in rollback-journal mode and permission to
launch a bounded Node header probe on each in-scope lookup. No concurrent
file replacement or journal-mode changes. The reader does not initialize or
migrate storage. Structural checks do not establish semantic agreement,
measurement validity, approval or provenance.

Only a blocked result may omit the observation. A present observation must
have v1 project and revision pins, matching specimen, drawing, build,
conditions, dimension and unit, nonblank ID, source, author and timestamp,
a finite numeric value and finite nonnegative expanded uncertainty.
The reader does not recompute the verdict.

## Open a current Project without initializing storage

The trusted host creates `sqliteProjectReader(privateFile, allowedProjectIds)`
and passes only the returned reader onward. Use an existing stable regular
file in rollback-journal mode, as for the pair reader. Call it with project ID,
snapshot ID and expected current revision; zero selects the current head.
Absent, out-of-scope or stale pins return null. A present record returns the
manifest and its validated responsibility plan when present. Unavailable or
incompatible storage raises a host-directed error without exposing the path.
The reader performs no schema creation, migration or saves. It does not
authenticate history or infer whether an absent plan was ever assigned.

## Guard a Project rename or inspection

With `sqliteProjectReader(file, ids, { forEdit: true })`, an in-scope record
includes `editToken` from the same read transaction. This does not change
`store.readProject()`. The panel ignores a well-formed token. Keep it with the
original decision, not in the manifest. It is a conflict check, not authority.

For Project saves, use `sqliteProjectEditor(file, revision, editToken)`.
Read the current record with `readProject(projectId, id)`, check its pins
and owners, and call `write(nextManifest)` once. For an inspection use
`write(nextManifest, pair)` with the original host-bound token; the head,
event and pair commit together or not at all. Always `close()` in a
`finally` block. A positive revision opens an existing file without schema
initialization and holds `BEGIN IMMEDIATE` through read, token comparison
and append. Revision zero creates without a token. A successful write
returns the next token, computed before commit. Other adapters and ordinary
`store.write()` do not enforce this Project-specific guard.

The digest covers local device, inode, birth time, snapshot key, head and
ordered snapshot events with their plans and pairs. Use a stable local
filesystem and the same rollback-journal restrictions as the reader.
This detects file changes between calls, not malicious storage or replacement
during a call. A mismatch requires a new decision, never an automatic retry.

## Opt in to PostgreSQL for Core heads and events

Pass a caller-owned [node-postgres](https://node-postgres.com/) `Pool` to
`await postgresStore(pool)` from `storage.mjs`. The host provides the driver,
connection settings and access controls. Use a dedicated PostgreSQL database
or a consistent, trusted schema search path on every connection. Opening a
store initializes the two Core tables and their index; the role needs the
corresponding schema permissions. The adapter does not own or end the pool.

Await `store.read(projectId, id)`, `store.write(manifest, expected)` and
`store.events(projectId)`; their manifest, revision and event results match
SQLite's manifest-only API. `store.close()` stops new operations on that handle;
the host drains existing work and shuts down its pool. A stale write appends
nothing. A failed event insert rolls back the head change. Event sequence
values may have gaps, including after rolled-back inserts.

Writes serialize across the Core tables so history cannot get ahead of a
committed head or appear out of order, and saves refuse inconsistent history.
The adapter scans history before writes, as SQLite does; this is intended for
bounded projects, not a throughput claim. No SQLite migration, plugin routing,
responsibility plans, Proof pairs or other database engines are included.

To run the opt-in test, make `pg` available to Node and set
`IRON_BIRD_TEST_POSTGRES_URL` to a disposable test database (the test creates
and drops its own schema). If the driver is installed separately, set
`IRON_BIRD_TEST_PG_MODULE` to the absolute path of its CommonJS entry point.
Run `node --test packages/core/storage-postgres.test.mjs`. Without the URL the
test is skipped and the default checks need neither a driver nor a server.
