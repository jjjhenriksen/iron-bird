# Synthetic tenant lifecycle

Run `node --test administration/tenants.test.mjs` on Node 24.
One in-memory registry reserves case-insensitive ASCII slugs, including
retired names. Each tenant has one exercise, a private session directory
and its own rubric and attempts. Only the host holds provisioning, issuance,
retirement and restoration controls. Give clients only the service and their
own session. Retirement clears sessions, not historical attempts.

Keep the exact retirement receipt on the host. Restoration requires it
once and callers need fresh sessions. No persistent storage, real accounts,
process isolation, or revocation of previously returned data is modeled.
