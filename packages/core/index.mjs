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
  const groups = ['claims', 'configurations', 'evidence', 'dependencies']
  if ('decisions' in m) groups.push('decisions')
  for (const group of groups) {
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
  // A decision cites evidence for its own claim. A rebuttal targets the
  // original premise, not an arbitrary string or a different claim.
  const evidence = new Set(m.evidence)
  const earlier = new Set()
  for (const row of m.decisions ?? []) {
    strings(row, 'decision', 'author', 'source', 'recordedAt')
    requireThat(timestamp(row.recordedAt), 'recordedAt')
    const claim = resolve(row.claimId, row.claimRevision, claims)
    const { argument, objection } = row
    strings(argument, 'reasoning', 'premise')
    requireThat(claim.assumptions.includes(argument.premise), 'argument premise')
    const cited = resolve(argument.evidenceId, argument.evidenceRevision, evidence)
    requireThat(cited.claimId === claim.id, 'evidence for different claim')
    let target = row
    if ('previousId' in row || 'previousRevision' in row) {
      target = resolve(row.previousId, row.previousRevision, earlier)
      requireThat(target.claimId === claim.id, 'previous decision for different claim')
    }
    if ('objection' in row) {
      strings(objection, 'premise', 'reason')
      requireThat(objection.premise === target.argument.premise, 'objection premise')
    }
    earlier.add(row)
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
    dependencies: ['fromRevision', 'toRevision'],
    decisions: ['claimRevision', 'previousRevision']
  }
  for (const [group, pins] of Object.entries(groups))
    if (Array.isArray(snapshot?.[group])) for (const row of snapshot[group]) exact(row, ...pins)
  if (Array.isArray(snapshot?.decisions))
    for (const row of snapshot.decisions) exact(row?.argument, 'evidenceRevision')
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
    requireThat(Object.hasOwn(settings, field) || ['claims','configurations','evidence','dependencies','decisions'].includes(field),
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

// Newest first. Validation guarantees an acyclic, same-claim history.
export function traceDecision(manifest, id) {
  validateManifest(manifest)
  const records = new Map([...manifest.claims, ...manifest.evidence, ...(manifest.decisions ?? [])]
    .map(row => [row.id, row]))
  let decision = manifest.decisions?.find(row => row.id === id)
  requireThat(decision, 'decision id')
  const history = []
  while (decision) {
    history.push({
      decision,
      claim: records.get(decision.claimId),
      evidence: records.get(decision.argument.evidenceId)
    })
    decision = records.get(decision.previousId)
  }
  return history
}
