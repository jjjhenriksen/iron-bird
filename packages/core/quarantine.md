# Serial-specific quarantine

Run `node --test packages/core/quarantine.test.mjs` on Node 24.
Create one in-memory quarantineRegister per inspection plan snapshot.
A trusted caller records each failure with fail(serial, failureId,
characteristicId), including failures on listed dimensions with planning
gaps. Use nonnegative integer serials and unique failure IDs.

Only the original authority object can dispose(actor, serial, failureId,
decision, rationale). Every open failure holds the item. When all have
decisions, any rejection prevails. No records means unknown, not passed.
Read state(serial) again after changes; returned copies are snapshots.

Synthetic role separation only. No identity authentication, persistent
storage, physical segregation, or assurance of inspection completeness.
