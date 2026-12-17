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
    if ('standards' in row)
      requireThat(Array.isArray(row.standards) && row.standards.every(text), 'standards')
    configuration(row)
  }
  for (const row of m.evidence) {
    strings(row, 'source', 'author', 'recordedAt', 'result')
    requireThat(timestamp(row.recordedAt), 'recordedAt')
    const claim = resolve(row.claimId, row.claimRevision, claims)
    requireThat(configuration(row) === configuration(claim), 'configuration mismatch')
  }
  const graph = new Map([...nodes].map(node => [node, []]))
  for (const edge of m.dependencies) {
    const from = resolve(edge.fromId, edge.fromRevision, nodes)
    const to = resolve(edge.toId, edge.toRevision, nodes)
    graph.get(from).push(to)
  }
  const visiting = new Set()
  function visit(node) {
    if (!graph.has(node)) return
    requireThat(!visiting.has(node), 'dependency cycle')
    visiting.add(node)
    for (const prerequisite of graph.get(node)) visit(prerequisite)
    visiting.delete(node)
    graph.delete(node)
  }
  for (const node of nodes) visit(node)
}

// A fractional token can round to a safe integer before validation. Use
// Node 24's original token only for identity fields, not measurement data.
function parseSnapshot(json) {
  const rounded = new WeakMap()
  const snapshot = JSON.parse(json, function (key, value, {source}) {
    if (Number.isSafeInteger(value) && value > 0 && /[.eE]/.test(source)) {
      const [mantissa, exponent = '0'] = source.split(/[eE]/)
      const decimals = mantissa.split('.')[1]?.length ?? 0
      const digits = mantissa.replace('.', '')
      let zeros = 0
      while (digits.at(-1 - zeros) === '0') zeros++
      if (decimals > Number(exponent) + zeros) {
        if (!rounded.has(this)) rounded.set(this, new Set())
        rounded.get(this).add(key)
      }
    }
    return value
  })
  function exact(row, ...pins) {
    const fields = rounded.get(row)
    if (fields) for (const key of ['schemaVersion', 'revision', ...pins])
      requireThat(!fields.has(key), key)
  }
  exact(snapshot)
  const groups = {
    configurations: ['designRevision'], claims: ['configurationRevision'],
    evidence: ['claimRevision', 'configurationRevision'],
    dependencies: ['fromRevision', 'toRevision']
  }
  for (const [group, pins] of Object.entries(groups))
    if (Array.isArray(snapshot?.[group])) for (const row of snapshot[group]) exact(row, ...pins)
  return snapshot
}

// Accept project settings only. Never merge untrusted input into protected policy.
export function normalizeConfiguration(channel, input) {
  requireThat(['file', 'conversation', 'ui'].includes(channel), 'channel')
  if (channel === 'file') requireThat(typeof input === 'string', 'file')
  const row = typeof input === 'string' ? parseSnapshot(input) : validateEnvelope(input)
  envelope(row)
  strings(row, 'name')
  const { schemaVersion, id, projectId, revision, name } = row
  const settings = { schemaVersion, id, projectId, revision, name }
  for (const field of Object.keys(row)) {
    requireThat(Object.hasOwn(settings, field) || ['claims','configurations','evidence','dependencies'].includes(field),
      'project setting: ' + field)
  }
  return validateManifest({claims:[], configurations:[], evidence:[], dependencies:[], ...row})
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
  return validateManifest(parseSnapshot(json))
}
