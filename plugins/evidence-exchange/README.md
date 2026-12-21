# Iron Bird Evidence Exchange

*Make evidence load-bearing.*

Would you notice a changed lab record? Compare the incoming bundle with a
digest you kept separately. Matching bytes do not identify the sender.

Synthetic example · `iron_bird_export_evidence`, `iron_bird_import_evidence`

## Use and limits

Run `node --test plugins/evidence-exchange/export.test.mjs` on Node 24.
Call `exportEvidence({ projectId, revision, ids, records })` from index.mjs
or read the same result in the local tool's details. Supply plain JSON from
one already authorized namespace. Each record has exactly projectId, revision
(nonblank string or positive safe integer), id, source, actor, content
(nonblank text) and mode "synthetic". Selection is exact and type-sensitive.
Missing or ambiguous selections fail the entire export. Content is verbatim:
no redaction, reference expansion or verification of provenance.

The in-memory bundle contains compact v1 manifest text and a map of numbered
file names to text in selection order. Use UTF-8 without adding newlines.
Following the offline checksum procedure in #511, retain manifestSha256
outside the bundle on a trusted channel. Compare that pin before relying on
the manifest, then compare each file SHA-256 and require exactly the listed
files. A replacement bundle with its own pin proves nothing about origin.
No filesystem writes, live registration or authentication.

## Check incoming synthetic lab evidence

Call iron_bird_import_evidence or importEvidence with the exported bundle
and independently retained projectId, revision, expectedManifestSha256 and
provenance (ordered list of id, actor and source objects). Use exact v1
export bytes. The receiver rebuilds the manifest with file hashes and rejects
any difference. A digest copied from the sender alone is not a trust anchor.
Review the returned records before use: approved is always false. No identity
authentication, storage, live exchange or approval occurs.

## Compare beside chat
Build with Node 24: `node plugins/evidence-exchange/build.mjs NEW_DIRECTORY`.
Select the compact JSON.stringify output of the export's `bundle` (not
the entire export), then a separate compact JSON object with projectId,
revision, expectedManifestSha256 and ordered provenance as described above.
Keep the revision type exact. Use synthetic files only, at most 1 MiB each
and 256 records. Requires Web Crypto in a secure context. No network or
storage. Replacing a file rechecks the pair; Clear, hide or switching
sessions discards both. A match does not authenticate the sender or approve
anything. Never use a sender-supplied digest as independent verification.
