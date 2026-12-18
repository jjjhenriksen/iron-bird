# Evidence Exchange: synthetic export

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
No filesystem writes, import, live registration or authentication.
