import test from 'node:test'
import assert from 'node:assert/strict'
import preset from './supplier.json' with { type: 'json' }
import lifecycle from './lifecycle.json' with { type: 'json' }
import { composeProject } from './index.mjs'
import { review } from './supplier.mjs'

test('supplier stands alone and preserves lifecycle and protected policy', () => {
  const policy = { release: false }
  const single = composeProject(policy, preset)
  assert.deepEqual(single.defaults, { ...preset, integrations: {} })
  const combined = composeProject(policy, lifecycle, preset)
  assert.deepEqual(combined, composeProject(policy, preset, lifecycle))
  assert.deepEqual(combined.protectedPolicy, { release: false })
  assert.equal(combined.defaults.evidence['supplier'], preset.evidence['supplier'])
  assert.equal(combined.defaults.milestones.maintenance, lifecycle.milestones.maintenance)
})

test('S1 cannot substitute a fit check for compatibility', () => {
  const drawing = { kind: 'drawing', baseline: 'P2-C', lot: 'B-7', result: 'pass', id: 'D1' }
  const fluid = { ...drawing, kind: 'fluid', id: 'F1' }
  assert.deepEqual(review({ drawing }), { decision: 'hold', need: 'fluid' })
  for (const patch of [{ lot: 'B-8' }, { baseline: 'P2-B' }, { result: 'fail' }, { id: 'D1' }])
    assert.equal(review({ drawing, fluid: { ...fluid, ...patch } }).decision, 'hold')
  assert.deepEqual(review({ drawing, fluid }), {
    decision: 'accept', scope: 'P2-C/B-7', reports: ['D1', 'F1']
  })
})
