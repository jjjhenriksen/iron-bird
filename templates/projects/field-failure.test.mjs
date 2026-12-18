import test from 'node:test'
import assert from 'node:assert/strict'
import preset from './field-failure.json' with { type: 'json' }
import lifecycle from './lifecycle.json' with { type: 'json' }
import { composeProject } from './index.mjs'
import { review } from './field-failure.mjs'

test('field-failure stands alone and preserves lifecycle and protected policy', () => {
  const policy = { release: false }
  const single = composeProject(policy, preset)
  assert.deepEqual(single.defaults, { ...preset, integrations: {} })
  const combined = composeProject(policy, lifecycle, preset)
  assert.deepEqual(combined, composeProject(policy, preset, lifecycle))
  assert.deepEqual(combined.protectedPolicy, { release: false })
  assert.equal(combined.defaults.evidence['field-failure'], preset.evidence['field-failure'])
  assert.equal(combined.defaults.milestones.maintenance, lifecycle.milestones.maintenance)
})

test('repair is not evidence of effectiveness', () => {
  const incident = { serial: 'S7', revision: 'A', log: 'L2' }
  const repair = { serial: 'S7', id: 'R3', from: 'A', to: 'B' }
  const followUp = { serial: 'S7', revision: 'B', after: 'R3', profile: 'L2', cycles: 100, resets: 0 }
  assert.equal(review({ incident, repair }), 'open')
  assert.equal(review({ repair, followUp }), 'need incident')
  assert.equal(review({ incident, followUp }), 'need repair')
  for (const patch of [{ serial: 'S8' }, { revision: 'A' }, { cycles: 99 }, { after: 'R2' }])
    assert.equal(review({ incident, repair, followUp: { ...followUp, ...patch } }), 'open')
  assert.equal(review({ incident, repair, followUp }), 'effective in observed window')
  assert.equal(review({ incident, repair, followUp: { ...followUp, resets: 1 } }), 'reopen')
})
