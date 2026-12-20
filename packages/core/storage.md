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
