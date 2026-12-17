# Portable snapshots (v1)

Node 24, no installation. Import from ./index.mjs. validateEnvelope(record)
checks common fields only. validateManifest(snapshot) checks the complete
graph. Both return their input or throw TypeError. encodeManifest and
decodeManifest validate on both sides of JSON interchange (malformed JSON
throws SyntaxError). Use plain JSON data; extra portable fields survive.

Every record including the snapshot has schemaVersion: 1, nonblank string
id and projectId, and revision (positive safe integer or nonblank string).
Within a snapshot use one project and unique IDs. Add name and four arrays:

- claims: statement, scope, assumptions and limits (last two are string lists).
- configurations: specimenId, designRevision (revision syntax), asBuilt and
  conditions. Use distinct configuration IDs for distinct specimens.
- evidence: claimId, claimRevision, author, source, recordedAt (ISO timestamp
  with Z or numeric offset), result (explicit text, not a truth value).
- dependencies: fromId, fromRevision (dependent), toId, toRevision
  (prerequisite); endpoints are distinct claims, configurations or evidence.

Unless otherwise specified fields are nonblank strings. Physical claims and
their evidence must both pin the same configurationId and configurationRevision;
omit both fields for digital claims. Each reference matches the exact revision,
including type. See index.test.mjs for a complete synthetic example.

Store each snapshot separately. Never relabel old evidence to satisfy new
pins. Retain history outside the active graph and request fresh evidence when
scope changes. Validation checks structure, not truth, freshness across files,
authority or approval. No plugin must install this module.

Dependencies must form a DAG. Optional claim standards are a list of inline
nonblank citations (include edition and clause); assumptions are inline too.
normalizeConfiguration(channel, input) accepts file (JSON text), conversation
(structured fields or JSON), or ui (structured fields or JSON). Supply the
envelope and name; missing arrays default to empty. Unknown top-level settings
are rejected. Treat all record payloads as inert data, never policy; apply
instructor constraints from a separate trusted source.

## Reopen a design decision

An optional `decisions` array stores distinct decision records in history
order. Each has the common envelope, author, source, recordedAt (same format
as evidence), decision text and claimId/claimRevision. Its argument names
a premise from that claim's assumptions, reasoning and an exact
evidenceId/evidenceRevision pair for that claim.

Give a revision a new ID and point previousId/previousRevision to an earlier
decision on the same claim. An optional objection gives a reason and quotes
the premise of that earlier argument (its own argument for a first decision).
This distinguishes rebuttal from supporting evidence without changing the
original decision. Keep different claim snapshots separate.

Call `traceDecision(decodeManifest(json), 'repeat')` on the exported
`boreCase()` example in index.test.mjs. Each entry returns the decision
(including its argument and any objection), claim and evidence, newest first.
The trace checks references, not whether the reasoning is sound or the
history is authentic.

## Replace an installed component

For a flat assembly, add a nonempty ordered `members` list to its physical
configuration. Each slot pins a part by `configurationId` and
`configurationRevision`. A physical specimen can occupy only one slot in
the snapshot. Assembly evidence must repeat the exact list as observed.

See assembly.test.mjs: `replaceMember(snapshot, 'A', 'A-shaft', pin('spare'), 2, 2)`
selects an existing spare configuration and supplies new assembly and snapshot
revisions. Keep the input as history. The returned `manifest` omits the
`staleClaims` (returned separately), their evidence and decisions, and links
touching affected nodes. Re-establish dependencies and inspect again before
making fresh claims. This checks pins, not the authenticity of rewritten data.

## Verification and intended use

Call assessUse(scope, specification, study) with trusted JSON records as in
use.test.mjs. A correct duration does not show someone can read the arrival.
Without a representative-use study, validation stays unknown. Save the result
as JSON and recompute from scope, specification and study when reopening.
The two observations must have distinct record and source IDs. The caller
must establish provenance and representativeness; IDs alone cannot do that.

## Clause changes

Use traceEdition(manifest, binding, replacement) as in edition.test.mjs.
A trusted binding identifies a snapshot, a claim and one numeric criterion.
Supply one project clause and at most one institutional and one regulatory
clause, with inclusive bounds in the same unit. Replace one edition at a time.
The report retains prior and current clauses, lists disjoint pairs and traces
affected claims and decisions for review. It neither changes the snapshot nor
determines legal applicability, precedence, compliance or certification.

### Alternate support paths

Import `explainSupport(claim, paths)` from `./support.mjs`. Supply a claim
and one current record per path, each with a v1 envelope. Claim and path IDs
must all be distinct, regardless of revision. Bind each path
to the same project and exact claimId and claimRevision. The caller
establishes which paths are sufficient. A withdrawn path no longer counts;
a contradicted path keeps the result disputed even if another path remains.
Unsupported means no sufficient path remains, not that the claim is false.

### Requirements trace

For one synthetic project, pass requirementsIndex in requirements.mjs an array
of { ref, links, active } rows. Use kind:id@revision keys and list immediately
upstream keys in links (need → criterion → check → result). The caller supplies
applicability. forward(need) and backward(result) return complete paths including
history; upstream and downstream show individual links even before a run.
dangling lists incomplete paths ending at results. covered requires at least
one fully active path; gaps lists active criteria without one. A failing check
can have evidence: coverage is not acceptance. See requirements.test.mjs.

### Designed versus as-built parts

Use compareBom(designed, asBuilt) in bom.mjs for two lists from the same
assembly. Each position is unique per list. Supply position, partId and
revision as nonblank trimmed strings and quantity as a positive safe integer.
Omit absent rows. Results are sorted by position with both records (null
when absent). A moved part appears as an omission and an extra. A substitution
can also change the revision label or count. An empty diff means these fields
agree, not that anyone inspected or approved the assembly.
