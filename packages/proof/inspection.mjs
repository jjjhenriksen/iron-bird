import { isDeepStrictEqual } from 'node:util'
import { envelope, invalidate, nonblank, result } from './records.mjs'

// Compare integer nanometres so inclusive decimal limits are exact. Never
// round an unsupported observation into a pass.
function nm(mm) {
  if (!Number.isFinite(mm) || Math.abs(mm) > 1e6 || !/^-?\d+(\.\d{1,6})?$/.test(String(mm))) {
    throw new TypeError('Expected millimetres within ±1e6 at nanometre resolution')
  }
  return Math.round(mm * 1e6)
}

const identity = ['specimenId', 'designRevision', 'asBuilt', 'conditions', 'dimension']

export function inspectionContract(projectId, revision, scope) {
  const { specimenId, designRevision, asBuilt, conditions, dimension, nominal, tolerance } = scope
  if (!identity.every(key => nonblank(scope[key])) || nm(tolerance) < 0 ||
      nm(nominal) < 0 || (scope.unit !== undefined && scope.unit !== 'mm')) {
    throw new TypeError('Invalid CR-002 scope or tolerance')
  }
  return {
    ...envelope(projectId, 'CR-002', revision),
    dependencies: [{ id: 'drawing', revision: designRevision }, { id: specimenId, revision }],
    specimenId, designRevision, asBuilt, conditions, dimension, nominal, tolerance, unit: 'mm',
    rule: 'Accept complete containment including endpoints; reject only disjoint intervals; otherwise inconclusive.',
    limits: 'This specimen and dimension only. One observation cannot establish batch conformity or fitness for use.'
  }
}

// Date.parse normalizes impossible dates. Check the supplied calendar day
// before applying the offset, which can legitimately change the UTC day.
export function instant(text) {
  if (!nonblank(text) ||
      !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(text)) {
    return NaN
  }
  const time = Date.parse(text)
  const day = text.slice(0, 10)
  return Number.isFinite(time) && new Date(day).toISOString().startsWith(day) ? time : NaN
}

// Recompute once without history. Result IDs and issuance times vary;
// consistency does not establish custody or that this is the latest result.
function consistentPrior(contract, previous) {
  if (!nonblank(previous.id) || !Number.isFinite(instant(previous.recordedAt))) return false
  let expected
  try {
    expected = inspect(contract, previous.observation)
  } catch (error) {
    if (error instanceof TypeError) return false
    throw error
  }
  return expected.status !== 'blocked' && isDeepStrictEqual(previous, {
    ...expected, id: previous.id, recordedAt: previous.recordedAt
  })
}

export function inspect(input, observation, previous) {
  const contract = inspectionContract(input.projectId, input.revision, input)
  if (!isDeepStrictEqual(contract, input)) throw new TypeError('Unexpected CR-002 criteria')
  const request = why => result(contract, 'blocked', why + ' Supply a fresh inspection for ' +
    contract.specimenId + ' under drawing ' + contract.designRevision + '.', { needsObservation: true })
  if (!observation) return request('No observation.')
  const mismatches = ['schemaVersion', 'projectId', 'revision', ...identity, 'unit']
    .filter(key => observation[key] !== contract[key])
  if (!nonblank(observation.id)) mismatches.push('id')
  if (mismatches.length) return request('Observation scope mismatch: ' + mismatches.join(', ') + '.')
  const { source, author, recordedAt, value, expandedUncertainty } = observation
  const time = instant(recordedAt)
  if (!nonblank(source) || !nonblank(author) || !Number.isFinite(time)) {
    return request('Missing or invalid inspection provenance.')
  }
  if (previous !== undefined) {
    const prior = previous?.observation
    if (!isDeepStrictEqual(previous?.contract, contract) || !nonblank(prior?.id) ||
        prior.id === observation.id || !(time > instant(prior.recordedAt)) ||
        !consistentPrior(contract, previous)) {
      return request('Remeasurement requires the prior result for this contract, a distinct ID and a later instant.')
    }
  }
  const reading = nm(value)
  const spread = nm(expandedUncertainty)
  if (spread < 0) throw new TypeError('Negative expanded uncertainty')
  const center = nm(contract.nominal)
  const width = nm(contract.tolerance)
  const low = reading - spread
  const high = reading + spread
  const min = center - width
  const max = center + width
  const status = low >= min && high <= max ? 'accepted'
    : high < min || low > max ? 'rejected' : 'inconclusive'
  const reason = {
    accepted: 'Entire interval inside tolerance. ' + contract.limits,
    rejected: 'Entire interval outside tolerance. ' + contract.limits,
    inconclusive: 'Interval crosses or touches a limit from outside. Nominal reading alone cannot decide; supply a new observation with lower uncertainty.'
  }[status]
  return result(contract, status, reason, {
    observation, unit: 'mm', interval: [low / 1e6, high / 1e6],
    allowed: [min / 1e6, max / 1e6], needsObservation: status === 'inconclusive',
    dependencies: [...contract.dependencies, { id: contract.id, revision: contract.revision },
      { id: observation.id, revision: observation.revision }]
  })
}

export function inspectionDemo(projectId = 'synthetic-bench') {
  const scope = { specimenId: 'S1', designRevision: 'B', asBuilt: 'built to B',
    conditions: '20 C', dimension: 'bore diameter' }
  const drawingB = inspectionContract(projectId, 1, { ...scope, nominal: 10, tolerance: 0.05 })
  const first = { ...envelope(projectId, 'inspection-1', 1), ...scope, unit: 'mm',
    value: 10.04, expandedUncertainty: 0.03, source: 'synthetic bench', author: 'fixture',
    recordedAt: '2026-12-16T12:00:00Z' }
  const second = { ...first, id: 'inspection-2', recordedAt: '2026-12-16T13:00:00Z',
    value: 10.03, expandedUncertainty: 0.01 }
  const before = inspect(drawingB, first)
  const after = inspect(drawingB, second, before)
  const drawingC = inspectionContract(projectId, 2, { ...scope, specimenId: 'S2',
    designRevision: 'C', asBuilt: 'built to C', nominal: 10, tolerance: 0.02 })
  return { before, after, stale: invalidate([before, after], drawingC.dependencies),
    transfer: inspect(drawingC, second), pending: inspect(drawingC) }
}

// Work from the decimal spelling, not a rounded floating-point product.
// The inspection contract resolves whole nanometres only.
function scale(value, factor) {
  if (!Number.isFinite(value)) throw new TypeError('Expected a finite measurement')
  const [whole, fraction = ''] = String(value).split('.')
  if (/e/i.test(String(value))) throw new TypeError('Outside inspection precision or range')
  const denominator = 10n ** BigInt(fraction.length)
  const numerator = BigInt(whole + fraction) * factor
  if (numerator % denominator !== 0n) throw new TypeError('Sub-nanometre precision')
  const mm = Number(numerator / denominator) / 1e6
  if (Math.abs(mm) > 1e6) throw new TypeError('Outside inspection range')
  return mm
}

export function toMillimetres(observation) {
  const { unit, value, expandedUncertainty } = observation
  if (unit !== 'in' && unit !== 'mm') throw new TypeError('Unsupported inspection unit')
  const factor = unit === 'in' ? 25400000n : 1000000n
  const reading = scale(value, factor)
  const spread = scale(expandedUncertainty, factor)
  if (spread < 0) throw new TypeError('Negative expanded uncertainty')
  const original = structuredClone(observation)
  if (unit === 'mm') return original
  return { ...structuredClone(original), unit: 'mm', value: reading,
    expandedUncertainty: spread, original, mmPerInch: 25.4 }
}

// The caller resolves the trusted contract and source, never the claimant.
// A true statement about a reading is not necessarily a valid decision.
export function checkInspectionClaim(contract, observation, claim, previous) {
  const checked = inspect(contract, observation, previous)
  const quote = claim?.quote
  const sourceMatched = Boolean(checked.observation && isDeepStrictEqual(quote, {
    projectId: observation.projectId, id: observation.id, revision: observation.revision,
    specimenId: observation.specimenId, designRevision: observation.designRevision,
    dimension: observation.dimension, asBuilt: observation.asBuilt, conditions: observation.conditions,
    unit: observation.unit, value: observation.value, expandedUncertainty: observation.expandedUncertainty
  }))
  const decisionSupported = sourceMatched && claim.contractId === contract.id &&
    claim.contractRevision === contract.revision && claim.verdict === checked.status
  return { sourceMatched, decisionSupported, evaluated: checked.status, reason: checked.reason }
}
