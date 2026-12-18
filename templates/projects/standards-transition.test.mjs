import test from 'node:test'
import assert from 'node:assert/strict'
import preset from './standards-transition.json' with { type: 'json' }
import lifecycle from './lifecycle.json' with { type: 'json' }
import { composeProject } from './index.mjs'
import { review } from './standards-transition.mjs'

test('standards-transition stands alone and preserves lifecycle and protected policy', () => {
  const policy = { release: false }
  const single = composeProject(policy, preset)
  assert.deepEqual(single.defaults, { ...preset, integrations: {} })
  const combined = composeProject(policy, lifecycle, preset)
  assert.deepEqual(combined, composeProject(policy, preset, lifecycle))
  assert.deepEqual(combined.protectedPolicy, { release: false })
  assert.equal(combined.defaults.evidence['standards-transition'], preset.evidence['standards-transition'])
  assert.equal(combined.defaults.milestones.maintenance, lifecycle.milestones.maintenance)
})

test('no edition change by recency or missing scope', () => {
  const pair = { baseline: 'ST-A', candidate: 'ST-B', unit: 'U1', crosswalk: '4:5' }
  const site = { unit: 'U1', category: 'indoor' }
  for (const patch of [{}, { site: { ...site, unit: 'U2' } }, { site, crosswalk: '4:6' }])
    assert.deepEqual(review({ ...pair, ...patch }), {
      baseline: 'ST-A', applicability: 'uncertain', next: 'request scope evidence'
    })
  assert.deepEqual(review({ ...pair, site }), {
    baseline: 'ST-A', applicability: 'applicable', next: 'review adoption'
  })
  assert.equal(review({ ...pair, site: { ...site, category: 'outdoor' } }).next, 'record exclusion')
  assert.throws(() => review({ ...pair, candidate: 'ST-C' }), TypeError)
})
