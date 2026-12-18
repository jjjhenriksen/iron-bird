# Rehearse a failed project schema upgrade

On Node 24 run `node --test administration/upgrade.test.mjs`.
Supply rehearseUpgrade(saved, backup) with separate trusted local synthetic
files. Only the temporary working copy is migrated. A schema-0 reader rejects
the committed schema-1 file. Recovery checks SHA-256 against the original
before staging, before rename and after reopening. The legacy reader must
accept the restored version. Even whitespace changes invalidate a backup.

Inputs stay unchanged. This exercises the snapshot format, not executable
downgrade, backup authenticity, concurrent writers or power-loss recovery.
