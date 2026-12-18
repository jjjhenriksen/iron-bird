# Proof — standalone specification checks

Node 24, no install. Run `node smoke.mjs` or `node --test` here.
Import from index.mjs. flightDemo(projectId) and inspectionDemo(projectId)
are synthetic examples, not evidence of an external run or measurement.

- Import checkMach from `./mach-envelope.mjs`. For a model validated
  from Mach 0.2 through 0.8, `checkMach(0.81, { minimumMach:0.2, maximumMach:0.8 })`
  flags extrapolation above the upper limit. Mach 0.8 is in range.
  Compare finite JavaScript numbers without rounding. This checks only
  one coordinate, not model accuracy or fitness for use.
- verifyFlight(flightContract(projectId, revision), {authorized: true, runner})
  invokes the caller's trusted synchronous runner with {id, departure, arrival,
  revision}. Return {minutes, days} (integer local date delta). The caller
  must enforce permission and pin the actual implementation to that revision.
  No shell, checkout or automatic repair. Inspect cases separately.
- inspectionContract(projectId, revision, scope) takes string specimenId,
  designRevision, asBuilt, conditions and dimension plus nominal and tolerance
  in mm. inspect(contract, observation) expects that exact identity and
  project/revision, schemaVersion 1, distinct observation id, source, author,
  recordedAt (ISO with offset), unit 'mm', value and expandedUncertainty.
  Use JSON numbers at most six fractional places, magnitude ≤ 1,000,000 mm.
  Unsupported precision or malformed numeric data throws TypeError.
  For remeasurement use inspect(contract, observation, previousResult).
  Supply the last observation-bearing result for this contract. A repeated
  ID or a time not strictly later at millisecond resolution blocks the check.
  Two arguments evaluate one observation without history. The caller retains
  trusted history, checks older IDs and manages custody. Proof cannot verify
  that a physical measurement occurred.
- invalidate(results, changes) creates a current view; retain original
  records separately. Each {projectId,id,revision} describes a direct
  dependency's new version (omit projectId only for single-project input).
  Bump contract revision when criteria or configuration change. Re-run
  verifyFlight explicitly with authorization; never synthesize a reading.

For inch records use `inspect(contract, toMillimetres(observation))`.
The adapter multiplies both value and expandedUncertainty by 25.4 for
`in`, retaining the full source record as `original` and the factor as
`mmPerInch`. It copies `mm` unchanged. Other units, negative uncertainty,
and conversions outside the inspection range or requiring rounding to
whole nanometres throw TypeError. Scope and provenance checks remain
with inspect; the plugin still expects millimetres.

### One-sided force readings

Import `assessForceBound` from `./censored.mjs`. For example,
`assessForceBound({ relation:'>=', newtons:20 }, { minimumN:19, maximumN:21 })`
accepts the minimum but leaves the maximum inconclusive: the force might
be 22 N. Supply inclusive bounds (`>=` or `<=`) in whole newtons only.
The caller must establish the bound; saturation alone does not establish
a calibrated limit. There is no overall verdict.

### Supplied analysis (standalone)
Import `evaluateAnalysis(contractJSON, reportJSON)` from `./analysis.mjs`.
Both arguments are JSON text; see `analysis.test.mjs` for a complete pair.
Supply a trusted v1 contract with finite inclusive maximum, method, unit,
author, source and ordered nonempty string lists for assumptions, inputs
and limitations. The report replaces maximum with value, contractId and
offset-aware recordedAt, has its own id and matches all other fields exactly.
Numeric revisions must be exact positive safe integers in the original JSON
on both sides. String pins match only identical strings. Use JavaScript
Number precision for the maximum and value. Invalid criteria throw;
missing or mismatched evidence blocks. Only a matching value above the limit
is rejected. Acceptance compares a reported number, not the truth of the
assumptions, authorship or analysis. No source is opened or run.

### Sampled bridge holds

For a timestamped synthetic hold, include `sampleTimesMs` in the hold
record. Use strictly increasing integer milliseconds from zero through
the end event, with at most 2000 ms between samples. Missing coverage
blocks reliance even if the observer marks the hold continuous. This
checks timing, not the load between readings. Summary-only records retain
the observer-based check; they do not establish sampled coverage.

## Synthetic visual evidence

Import verifyMark from visual.mjs.
verifyMark(contract, current) checks a 3×3 row-major grayscale Uint8Array
against center-mark-v1 (white center, black surround). See visual.test.mjs.
Pin the SHA-256 of the nine bytes, source, author and canonical UTC timestamp
in the trusted contract. Supply the latest image from trusted storage.
Call invalidate on replacement and issue a new contract revision to repin.
Historical bytes alone cannot establish freshness. No camera, browser,
identity verification or physical alignment is implied.

## Recheck a synthetic flight receipt

Use verifyFlightReceipt from receipt.mjs with the CR-001 contract, a trusted
review and a separately obtained receipt (receipt.test.mjs). The coordinator
must authenticate the runner, establish independent identities, supply a fresh
run ID, hash the reviewed implementation and authorize the check. Proof compares
those pins and the complete contract, then scores the ordered outputs itself.
It neither executes external code nor authenticates a receipt. Retain the run
with its result and invalidate on revision changes.

## Browser acceptance: CR-001 A

Use browserCase(projectId, revision) in browser.mjs. In an authorized browser
load the reviewed build at 1280 × 720 CSS pixels, enter the supplied departure
and arrival, submit and read the visible arrival-day label. Expect "+1 day".
The trusted adapter must verify build identity and actual execution, retain
the trace and pin its JSON extract by SHA-256 and fresh run ID. See
browser.test.mjs for the extract shape. Pass that exact UTF-8 string to
checkBrowser with the separate review. Missing execution or untrusted evidence
blocks the check; observed wrong text fails. A function result cannot substitute.
The tests exercise the comparator with synthetic records only. They neither
launch a browser nor authenticate the adapter. Live acceptance remains open.

### Checking a reviewer count

Use `recount(snapshot, pin, x, claimed)` from `./recount.mjs` with a nonempty
JSON array of finite numeric [x,y] pairs and a trusted lowercase SHA-256
digest of its UTF-8 text. The result compares the claim with the number
of matching rows, including duplicates. Equality is exact after conversion
to JavaScript numbers. The checker rejects source numbers that change
when converted back to decimal. Supply an already validated numeric query;
normalize units first and do not use for tolerance bands. A match does not
establish independence, calibration accuracy or completeness of the source.

## Keep a local flight demo result

From this directory, run `node offline.mjs` to print JSON. To save it, use
`node offline.mjs > flight-result.json` with a fresh filename. The shell
writes the file; Proof does not require Black Box. The synthetic result
includes the failed 405-minute calculation and the passing 225-minute
correction. `archived: false` means there is no archive receipt.

### Checking a cited inspection decision

Call `checkInspectionClaim(contract, observation, claim, previous)` with
independently resolved CR-002 records, including the prior result for a
remeasurement. The claim supplies contractId, contractRevision, verdict and
a quote (projectId, id, revision, specimenId, designRevision, dimension,
asBuilt, conditions, unit, value, expandedUncertainty). A source match
requires that exact measurement tuple and a usable in-scope observation.
Decision support additionally requires the pinned contract and the verdict
recomputed from the source, never the quote. The evaluated status and reason
describe the source even if the citation fails. This checks consistency,
not provenance authenticity, physical conformity or batch acceptance.
