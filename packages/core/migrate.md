# Local snapshot upgrade

Use migrateSnapshot(file) from migrate.mjs on a private working copy in
a trusted, single-writer directory. Synthetic schema 0 has version 1 records
but may omit empty collections. The migration fills absent collections,
preserves IDs and pins, and validates the resulting version 1 manifest.
A valid current file is not rewritten. Other versions are rejected.

A flushed private file is read back before same-filesystem rename. The
optional synchronous beforeCommit callback is a fault-injection seam.
An abrupt exit before rename may leave a private .migration-* directory;
retry from the original, never from staging. No multiwriter guarantee,
power-loss durability, file metadata preservation or remote-store claim.

Run node --test packages/core/migrate.test.mjs on Node 24.
