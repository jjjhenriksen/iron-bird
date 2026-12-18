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
  const installed = new Set()
  for (const row of configs) {
    strings(row, 'specimenId', 'asBuilt', 'conditions')
    revision(row.designRevision, 'designRevision')
    if ('members' in row) {
      requireThat(Array.isArray(row.members) && row.members.length, 'assembly members')
      for (const pin of row.members) {
        const part = resolve(pin.configurationId, pin.configurationRevision, configs)
        requireThat(!('members' in part) && part.specimenId !== row.specimenId &&
          !installed.has(part.specimenId), 'assembly member')
        installed.add(part.specimenId)
      }
    }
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
    const config = configuration(claim)
    requireThat(configuration(row) === config, 'configuration mismatch')
    requireThat(isDeepStrictEqual(row.members, config?.members), 'evidence membership')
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
    if (key === 'schemaVersion' && value === 0)
      requireThat(source === '0', 'schemaVersion')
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
  for (const rows of [snapshot?.configurations, snapshot?.evidence])
    if (Array.isArray(rows)) for (const row of rows)
      if (Array.isArray(row?.members)) for (const pin of row.members) exact(pin, 'configurationRevision')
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

// Keep the original snapshot as history. Only unaffected records survive
// in the active graph; a replacement cannot inherit a prior inspection.
export function replaceMember(snapshot, assemblyId, oldId, replacement, assemblyRevision, snapshotRevision) {
  const next = structuredClone(validateManifest(snapshot))
  const assembly = next.configurations.find(row => row.id === assemblyId)
  const slot = assembly?.members?.findIndex(pin => pin.configurationId === oldId)
  requireThat(slot >= 0 && replacement.configurationId !== oldId, 'replacement')
  requireThat(assemblyRevision !== assembly.revision && snapshotRevision !== next.revision, 'new revisions')
  next.revision = snapshotRevision
  assembly.revision = assemblyRevision
  assembly.members[slot] = structuredClone(replacement)

  // Follow prerequisite -> dependent, including implicit physical pins.
  const dependents = new Map()
  function link(to, from) {
    if (!dependents.has(to)) dependents.set(to, [])
    dependents.get(to).push(from)
  }
  for (const edge of next.dependencies) link(edge.toId, edge.fromId)
  for (const claim of next.claims) link(claim.configurationId, claim.id)
  for (const item of next.evidence) link(item.claimId, item.id)
  const affected = new Set([assemblyId])
  for (const id of affected)
    for (const dependent of dependents.get(id) ?? []) affected.add(dependent)

  const staleClaims = next.claims.filter(row => affected.has(row.id))
  next.claims = next.claims.filter(row => !affected.has(row.id))
  next.evidence = next.evidence.filter(row => !affected.has(row.id))
  next.dependencies = next.dependencies.filter(edge => !affected.has(edge.fromId) && !affected.has(edge.toId))
  if (next.decisions) next.decisions = next.decisions.filter(row => !affected.has(row.claimId))
  return {manifest:validateManifest(next), staleClaims}
}

// Trusted fixture records, not authentication of a study or its participants.
export function assessUse(scope, specification, study = null) {
  validateEnvelope(scope)
  strings(scope, 'intendedUse')
  function observation(row, kind) {
    validateEnvelope(row)
    strings(row, 'sourceId')
    requireThat(row.kind === kind && row.projectId === scope.projectId &&
      row.revision === scope.revision && row.subjectId === scope.id, 'evidence scope')
    requireThat(typeof row.passed === 'boolean', 'observation result')
    return row.passed ? 'supported' : 'contradicted'
  }
  const verification = observation(specification, 'specification')
  let validation = 'unknown'
  if (study !== null) {
    validation = observation(study, 'representative-use')
    requireThat(study.intendedUse === scope.intendedUse, 'intended use')
    requireThat(study.id !== specification.id && study.sourceId !== specification.sourceId,
      'reused evidence')
  }
  return structuredClone({ scope, specification, study, verification, validation })
}

// Compare one declared criterion across editions. Applicability is supplied,
// not inferred from citation text. Bounds are inclusive in a common unit.
export function traceEdition(manifest, binding, replacement) {
  validateManifest(manifest)
  validateEnvelope(binding)
  portable(replacement)
  const { projectId, revision, claimId, claimRevision, clauses } = binding
  strings(binding, 'criterion', 'unit')
  requireThat(projectId === manifest.projectId && revision === manifest.revision &&
    binding.snapshotId === manifest.id && manifest.claims.some(row =>
      row.id === claimId && row.revision === claimRevision), 'applicability pin')
  const sources = new Set()
  function bounds(row) {
    strings(row, 'authority', 'document', 'clause', 'edition')
    requireThat(['project', 'institution', 'regulator'].includes(row.authority) &&
      row.unit === binding.unit && row.criterion === binding.criterion &&
      Number.isFinite(row.low) && Number.isFinite(row.high) && row.low <= row.high,
    'clause bounds')
  }
  requireThat(Array.isArray(clauses), 'clauses')
  for (const row of clauses) {
    bounds(row)
    requireThat(!sources.has(row.authority), 'ambiguous authority')
    sources.add(row.authority)
  }
  bounds(replacement)
  const prior = clauses.find(row => row.authority === replacement.authority)
  requireThat(sources.has('project') && prior && prior.document === replacement.document &&
    prior.clause === replacement.clause && prior.edition !== replacement.edition, 'edition change')
  const current = clauses.map(row => row === prior ? replacement : row)
  const conflicts = []
  for (const [i, a] of current.entries()) {
    for (const b of current.slice(i + 1)) {
      if (a.high < b.low || b.high < a.low) conflicts.push([a.authority, b.authority])
    }
  }

  const affected = new Set([claimId])
  for (const id of affected) {
    for (const edge of manifest.dependencies) if (edge.toId === id) affected.add(edge.fromId)
    for (const item of manifest.evidence) if (item.claimId === id) affected.add(item.id)
    for (const claim of manifest.claims) if (claim.configurationId === id) affected.add(claim.id)
  }
  const pin = ({ id, revision }) => ({ id, revision })
  return structuredClone({ binding, current, conflicts,
    status: conflicts.length ? 'unresolved conflict' : 'review required',
    claims: manifest.claims.filter(row => affected.has(row.id)).map(pin),
    decisions: (manifest.decisions ?? []).filter(row => affected.has(row.claimId)).map(pin) })
}

// One product family, inclusive numeric serial ranges. No nearest revision fallback.
export function revisionAtSerial(ranges, serial) {
  const valid = n => Number.isSafeInteger(n) && n >= 0
  requireThat(Array.isArray(ranges) && valid(serial), 'serial query')
  for (const row of ranges) {
    requireThat(valid(row?.first) && valid(row.last) && row.first <= row.last, 'serial range')
    revision(row.revision, 'revision')
  }
  let previous = -1
  let selected
  for (const row of ranges.toSorted((a, b) => a.first - b.first)) {
    requireThat(row.first > previous, 'overlapping serial ranges')
    if (row.first <= serial && serial <= row.last) selected = row.revision
    previous = row.last
  }
  if (selected === undefined) throw new RangeError('No applicable revision')
  return selected
}

// Synthetic v0 snapshots used v1 records but omitted empty collections.
export function upgradeSnapshot(json) {
  if (typeof json !== 'string') throw TypeError('Expected snapshot JSON')
  const row = parseSnapshot(json)
  if (row?.schemaVersion === 1) return validateManifest(row)
  requireThat(row?.schemaVersion === 0, 'snapshot version')
  return validateManifest({ claims: [], configurations: [], evidence: [], dependencies: [],
    ...row, schemaVersion: 1 })
}
