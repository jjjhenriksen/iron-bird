import { composeProject } from './index.mjs'
import civil from './civil.json' with { type: 'json' }
import education from './education.json' with { type: 'json' }
import { evaluateBridgeHold } from '../../packages/proof/bridge-hold.mjs'

const plan = composeProject({ physicalRun: false }, civil, education)
const hold = {
  projectId: 'synthetic-stick-bridge', contractId: 'load', revision: 1,
  specimen: 'A', adhesive: 'glue-1', cure: 'cured',
  spanMm: 500, supports: 'simple', placement: 'midspan',
  kind: 'hold', author: 'Synthetic observer', source: 'Synthetic notebook A',
  recordedAt: '2026-05-01T12:00:00Z', supervised: true, continuous: true,
  end: 'supported', minGrams: 20000, maxGrams: 20010, minMs: 60000, maxMs: 60100
}
const check = entry => evaluateBridgeHold(entry).load.status
console.log(JSON.stringify({
  synthetic: true, plan, request: plan.defaults.evidence.load,
  photo: check({ kind: 'photo' }), hold: check(hold),
  uncertain: check({ ...hold, minMs: 59999 }),
  substitution: check({ ...hold, specimen: 'B' })
}))
