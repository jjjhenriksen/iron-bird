import test from 'node:test'
import assert from 'node:assert/strict'
import preset from './hil.json' with { type: 'json' }
import lifecycle from './lifecycle.json' with { type: 'json' }
import { composeProject } from './index.mjs'
import { review } from './hil.mjs'

test('hil stands alone and preserves lifecycle and protected policy', () => {
  const policy = { release: false }
  const single = composeProject(policy, preset)
  assert.deepEqual(single.defaults, { ...preset, integrations: {} })
  const combined = composeProject(policy, lifecycle, preset)
  assert.deepEqual(combined, composeProject(policy, preset, lifecycle))
  assert.deepEqual(combined.protectedPolicy, { release: false })
  assert.equal(combined.defaults.evidence['hil'], preset.evidence['hil'])
  assert.equal(combined.defaults.milestones.maintenance, lifecycle.milestones.maintenance)
})

test('an injected fault cannot stand in for a shutdown trace', () => {
  const plan = { bench: 'V1', controller: 'C2' }
  const run = { ...plan, injection: { run: 'R1', fault: 'dropout', ms: 100 } }
  const observation = { run: 'R1', output: 'shutdown', ms: 150 }
  assert.equal(review(plan), 'planned, not run')
  assert.equal(review(run), 'injected, unobserved: rerun')
  assert.equal(review({ ...run, observation }), 'simulated criterion met')
  assert.equal(review({ ...run, observation: { ...observation, ms: 151 } }), 'late: rerun')
  assert.equal(review({ ...run, observation, controller: 'C3' }), 'rerun')
  for (const patch of [{ ms: 99 }, { run: 'R0' }, { output: 'running' }])
    assert.equal(review({ ...run, observation: { ...observation, ...patch } }), 'rerun')
})
