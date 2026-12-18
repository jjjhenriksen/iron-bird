# Colliding project IDs across tenant switches

On Node 24 run `node --test qualification/tenant-switch.test.mjs`.
Each order provisions two disposable tenants in one registry. Only session
objects change between reads. Both tenants use the same exercise, learner,
project, event and revision IDs. The test never selects a storage provider.

Across six fresh sessions expect 18 exact own results, six empty peer
searches and 18 detected contaminations. Each negative control adds the
peer marker to a copy of a valid result; no production state is modified.
These are synthetic service calls, not browser rendering, live Gateway
session isolation or evidence of pre-seal denial.
