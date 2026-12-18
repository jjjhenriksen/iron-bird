# Restore a synthetic Black Box history

Run node --test qualification/restore.test.mjs with Node 24. The source
exports five events as JSON. Each new process receives only that archive
on stdin, three standalone runtime modules in a fresh directory and two
paths for negative read checks. Node must deny both repository and source
database reads. No repository imports or shared database are needed.

After SQLite reopen, compare the ordered SHA-256 digests of the replayed
JSON events against the original events held by the parent. Removing the
evidence referenced by the disposition must reject the whole batch and
leave zero rows. Changing dissent text is schema-valid: only the external
digest comparison detects that change.

This checks embedded events, not external attachments, signed provenance,
cross-version migration or host isolation. Node permissions are a test
guard, not a security boundary. An unavailable runtime is not a pass.
