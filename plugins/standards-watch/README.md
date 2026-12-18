# Standards Watch

Build with `node plugins/standards-watch/build.mjs NEW_DIRECTORY`. The standalone
OpenClaw entry declares only `iron_bird_watch_standards`. No registry change.

Supply a disclosed synthetic Core snapshot, document name and two complete
editions, e.g. baseline `{"edition":"A","clauses":[{"id":"2","text":"100 ticks"}]}`
and candidate B with 90 ticks. For document Spec, put the exact string
`["Spec","A","2"]` (compact JSON tuple) in the claim's standards array.
The tool flags direct decisions per changed citation, including historical
decisions. Missing candidate IDs mean removal, so never use partial exports.

Text comparison includes whitespace. Free prose, other encodings, indirect
dependencies and new clauses are not evaluated. Check coverage and applicability
manually. No adoption, compliance finding or edits. See watch.test.mjs for
the synthetic example with an SDK stub, not live activation.
