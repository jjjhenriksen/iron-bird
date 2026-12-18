import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { composeProject } from './index.mjs'
import lifecycle from './lifecycle.json' with { type: 'json' }
import education from './education.json' with { type: 'json' }

const policy = { review: { independent: true }, release: false }

test('standalone lifecycle keeps all six decisions without integrations', () => {
  const { defaults } = composeProject(policy, lifecycle)
  assert.deepEqual(Object.keys(defaults.milestones),
    ['need', 'design', 'production', 'operation', 'maintenance', 'retirement'])
  assert.deepEqual(defaults.integrations, {})
  assert.match(defaults.artifacts['decision-log'], /previous decision/)
  assert.match(defaults.evidence.transition, /revision-specific/)
})

for (const file of readdirSync(new URL('.', import.meta.url)).filter(f => f.endsWith('.json'))) {
  const { default: preset } = await import('./' + file, { with: { type: 'json' } })
  test('preserve lifecycle and education with ' + file, () => {
    const plan = composeProject(policy, lifecycle, preset, education)
    assert.deepEqual(plan, composeProject(policy, education, preset, lifecycle))
    assert.deepEqual(plan.protectedPolicy, policy)
    assert.notEqual(plan.protectedPolicy.review, policy.review)
    for (const source of [lifecycle, preset, education])
      for (const [section, entries] of Object.entries(source))
        for (const [id, text] of Object.entries(entries))
          assert.equal(plan.defaults[section][id], text)
    const conflict = { ...preset, milestones: { maintenance: 'Skip reinspection' } }
    assert.throws(() => composeProject(policy, lifecycle, conflict), /Conflicting defaults: milestones.maintenance/)
  })
}
