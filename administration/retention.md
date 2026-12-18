# Synthetic retention preview

Run `node --test administration/retention.test.mjs` on Node 24.
Pass previewRetention one namespace of synthetic metadata and a fixed
asOf time. Times are nonnegative safe integer milliseconds since Unix epoch.
Only unique IDs with expiresAt at or before asOf and explicit legalHold
false qualify. The host must consolidate all applicable holds first.

Held, unknown and unexpired rows contribute counts, not payloads. Duplicate
IDs invalidate the entire preview. This is not a deletion authorization,
legal determination or live hold lookup. No storage adapter is involved.
