# Proof — standalone specification checks

Node 24, no install. Run `node smoke.mjs` or `node --test` here.
Import from index.mjs. flightDemo(projectId) and inspectionDemo(projectId)
are synthetic examples, not evidence of an external run or measurement.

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
  Supply a separately identified new observation; the caller maintains
  identity, chronology and custody. Proof does not authenticate observations.
- invalidate(results, changes) creates a current view; retain original
  records separately. Each {projectId,id,revision} describes a direct
  dependency's new version (omit projectId only for single-project input).
  Bump contract revision when criteria or configuration change. Re-run
  verifyFlight explicitly with authorization; never synthesize a reading.
