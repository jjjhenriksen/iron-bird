import { evaluateBridgeHold, holdContract } from './bridge-hold.mjs'
import { nonblank } from './records.mjs'

const { projectId, revision, specimen, adhesive, cure } = holdContract
const scope = { projectId, revision, specimen, adhesive, cure }

function requireScope(record) {
  if (!Object.entries(scope).every(([key, value]) =>
    Object.hasOwn(record, key) && record[key] === value)) {
    throw new RangeError('Evidence must match the forecast specimen and revision')
  }
}

function observed(record, kind, field) {
  if (record === undefined) return { status: 'unknown' }
  requireScope(record)
  const keys = [...Object.keys(scope), 'kind', 'source', field]
  if (Reflect.ownKeys(record).length !== keys.length ||
      !keys.every(key => Object.hasOwn(record, key)) ||
      record.kind !== kind || !nonblank(record.source) ||
      !Number.isSafeInteger(record[field]) || record[field] < 0) {
    throw new TypeError('Expected sourced ' + kind + ' in ' + field)
  }
  return { status: 'recorded', value: record[field], source: record.source }
}

// Synthetic Warren forecast from the CR-003 trade example, pinned to A.
// A receipt total covers materials only. No forecast fills an evidence gap.
export function compareBridge({ hold, mass, receipt } = {}) {
  if (hold !== undefined) requireScope(hold)
  const run = hold === undefined ? undefined : evaluateBridgeHold(hold)
  const bound = run?.load.status === 'accepted'
    ? { status: 'lower-bound', minimum: run.observation.minGrams, source: run.observation.source }
    : { status: 'unknown' }

  return {
    synthetic: true, scope: { ...scope }, forecastSource: 'CR-003 Warren trade study',
    hold: run ?? { load: { status: 'not-run' } },
    capacity: { unit: 'g', predicted: 22000, observed: bound, ultimate: 'unknown' },
    mass: { unit: 'g', predicted: 410, observed: observed(mass, 'weighing', 'grams') },
    cost: {
      basis: 'materials', unit: 'USD cents', predicted: 1200,
      observed: observed(receipt, 'receipt-total', 'usdCents')
    }
  }
}
