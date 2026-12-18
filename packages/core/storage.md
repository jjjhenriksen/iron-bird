# Replaceable project heads

Use memoryStore() or sqliteStore(privateFile) from storage.mjs on Node 24.
Both synchronous adapters expose read(projectId, id), write(manifest, expected)
and close(). A read returns a detached latest Core manifest or null. Pass 0
to create revision 1; thereafter pass the last read revision and supply its
successor. Only the head needs numeric safe-integer revisions. A successful
write returns the revision. On Stale revision, reread and reconcile explicitly.
Do not retry blindly. Validation, locking and I/O errors are not stale edits.

SQLite uses a conditional statement per write; memory is instance-local.
Neither supplies history, authorization, or transactions across projects.
Run node --test packages/core/storage.test.mjs for synthetic conformance,
two local connections and file reopen. No shared database is needed.
