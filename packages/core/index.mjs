import { isDeepStrictEqual } from 'node:util'

function requireThat(ok, field) {
  if (!ok) throw new TypeError('Invalid ' + field)
}
const text = x => typeof x === 'string' && x.trim().length > 0
function revision(x, key) {
  requireThat(text(x) || (Number.isSafeInteger(x) && x > 0), key)
}
function strings(row, ...keys) {
  for (const key of keys) requireThat(text(row[key]), key)
}
function portable(value) {
  // Reject silent JSON losses (undefined, nonfinite numbers, dates, sparse arrays).
  const json = JSON.stringify(value)
  requireThat(json && isDeepStrictEqual(value, JSON.parse(json)), 'portable JSON')
  return json
}
function envelope(row) {
  requireThat(row?.schemaVersion === 1, 'schemaVersion')
  strings(row, 'id', 'projectId')
  revision(row.revision, 'revision')
}
export function validateEnvelope(row) {
  portable(row)
  envelope(row)
  return row
}

function timestamp(value) {
  if (!/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(value)
      || !Number.isFinite(Date.parse(value))) return false
  const day = value.slice(0, 10)
  return new Date(day).toISOString().startsWith(day)
}

function check(m) {
  envelope(m)
  strings(m, 'name')
  const records = new Map([[m.id, m]])
  for (const group of ['claims', 'configurations', 'evidence', 'dependencies']) {
    requireThat(Array.isArray(m[group]), group)
    for (const row of m[group]) {
      envelope(row)
      requireThat(row.projectId === m.projectId, 'projectId')
      requireThat(!records.has(row.id), 'duplicate id: ' + row.id)
      records.set(row.id, row)
    }
  }
  function resolve(id, rev, allowed) {
    const row = records.get(id)
    requireThat(row && allowed.has(row) && row.revision === rev, 'reference or revision: ' + id)
    return row
  }
  const configs = new Set(m.configurations)
  const claims = new Set(m.claims)
  const nodes = new Set([...configs, ...claims, ...m.evidence])
  function configuration(row) {
    if ('configurationId' in row || 'configurationRevision' in row)
      return resolve(row.configurationId, row.configurationRevision, configs)
  }
  for (const row of configs) {
    strings(row, 'specimenId', 'asBuilt', 'conditions')
    revision(row.designRevision, 'designRevision')
  }
  for (const row of claims) {
    strings(row, 'statement', 'scope')
    for (const key of ['assumptions', 'limits'])
      requireThat(Array.isArray(row[key]) && row[key].every(text), key)
    configuration(row)
  }
  for (const row of m.evidence) {
    strings(row, 'source', 'author', 'recordedAt', 'result')
    requireThat(timestamp(row.recordedAt), 'recordedAt')
    const claim = resolve(row.claimId, row.claimRevision, claims)
    requireThat(configuration(row) === configuration(claim), 'configuration mismatch')
  }
  for (const edge of m.dependencies) {
    const from = resolve(edge.fromId, edge.fromRevision, nodes)
    const to = resolve(edge.toId, edge.toRevision, nodes)
    requireThat(from !== to, 'self dependency')
  }
}
export function encodeManifest(manifest) {
  const json = portable(manifest)
  check(manifest)
  return json
}
export function validateManifest(manifest) {
  encodeManifest(manifest)
  return manifest
}
export function decodeManifest(json) {
  requireThat(typeof json === 'string', 'JSON input')
  return validateManifest(JSON.parse(json))
}
