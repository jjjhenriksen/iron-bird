import { isDeepStrictEqual } from 'node:util'
import { envelope, nonblank, result } from './records.mjs'
import { instant } from './inspection.mjs'

const lists = ['assumptions', 'inputs', 'limitations']
const labels = ['method', 'unit', 'author', 'source']
const pins = ['schemaVersion', 'projectId', 'revision', ...lists, ...labels]

// A rounded Number can look integral. Check that shifting the decimal
// point discards only zeroes in the original JSON token.
function exactRevision(source, value) {
  if (!Number.isSafeInteger(value) || value <= 0) return false
  const [mantissa, exponent = '0'] = source.split(/[eE]/)
  const [whole, fraction = ''] = mantissa.split('.')
  const places = fraction.length - Number(exponent)
  return places <= 0 || !/[1-9]/.test((whole + fraction).slice(-places))
}

function parse(text) {
  if (typeof text !== 'string') return null
  try {
    return JSON.parse(text, (key, value, { source }) => {
      if (key === 'revision' && typeof value === 'number' && !exactRevision(source, value)) {
        return undefined // Missing required pin fails shape validation on either side.
      }
      return value
    })
  } catch {
    return null
  }
}

function shape(record, extra) {
  const fields = ['id', ...pins, ...extra]
  return nonblank(record?.id) && Object.keys(record).length === fields.length &&
    fields.every(key => Object.hasOwn(record, key))
}

// Only the caller's contract defines the decision rule. Source is a label.
export function evaluateAnalysis(contractJSON, reportJSON) {
  const contract = parse(contractJSON)
  if (!shape(contract, ['maximum']) || contract.schemaVersion !== 1 ||
      !Number.isFinite(contract.maximum) || !labels.every(key => nonblank(contract[key])) ||
      !lists.every(key => Array.isArray(contract[key]) && contract[key].length &&
        contract[key].every(nonblank))) {
    throw new TypeError('Invalid analysis contract')
  }
  const { id, revision } = envelope(contract.projectId, contract.id, contract.revision)
  const dependencies = [{ id, revision }]
  const blocked = reason => result({ ...contract, dependencies: [] }, 'blocked', reason,
    { contract, executed: false })
  const analysis = parse(reportJSON)
  if (!shape(analysis, ['contractId', 'recordedAt', 'value']) ||
      !Number.isFinite(analysis.value) || !Number.isFinite(instant(analysis.recordedAt))) {
    return blocked('Supply a complete analysis with a finite value and valid timestamp.')
  }
  if (analysis.id === id || analysis.contractId !== id) return blocked('Invalid analysis or contract ID.')
  for (const key of pins) {
    if (!isDeepStrictEqual(analysis[key], contract[key])) return blocked('Analysis mismatch: ' + key)
  }
  const within = analysis.value <= contract.maximum
  const reason = 'Reported value ' + (within ? 'within' : 'above') +
    ' the maximum. Source not executed or authenticated.'
  return result({ ...contract, dependencies: [] }, within ? 'accepted' : 'rejected', reason, {
    contract, analysis, executed: false, dependencies: [...dependencies, { id: analysis.id, revision }]
  })
}
