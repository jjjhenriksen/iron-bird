import { calculateSheet } from '../packages/core/sheet.mjs'

const input = (name, value, unit = 'K') => ({ kind: 'input', name, value, unit })
const difference = (name, left, right) => ({ kind: 'formula', name, left, right,
  op: '-', source: 'First-order constant-power step: temperature differences' })

export function heatingThreshold(spec) {
  const { schemaVersion, projectId, id, revision, ambientK, initialK, limitK, steadyRiseK, tauS } = spec
  if (![ambientK, initialK, limitK, steadyRiseK, tauS].every(x => Number.isFinite(x) && x > 0))
    throw RangeError('Expected positive finite temperatures, steady rise and time constant')
  const sheet = calculateSheet({ schemaVersion, projectId, id, revision, rows: [
    input('ambient', ambientK), input('initial', initialK), input('limit', limitK),
    input('rise', steadyRiseK), input('tau', tauS, 's'),
    difference('needed', 'limit', 'initial'), difference('targetRise', 'limit', 'ambient'),
    difference('headroom', 'rise', 'targetRise')
  ] })
  const value = name => sheet.results.find(row => row.name === name).value
  if (value('needed') <= 0) return { sheet, status: 'already-met', seconds: 0 }
  if (value('headroom') <= 0) return { sheet, status: 'unreachable', seconds: null }
  // Invert the decaying gap to equilibrium; log1p preserves small steps.
  const seconds = tauS * Math.log1p(value('needed') / value('headroom'))
  if (!Number.isFinite(seconds) || seconds <= 0) throw RangeError('Unresolved crossing time')
  return { sheet, status: 'crossing', seconds }
}
