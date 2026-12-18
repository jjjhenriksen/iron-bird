import test from 'node:test'
import assert from 'node:assert/strict'
import { composeProject } from './index.mjs'
import preset from './industrial.json' with { type: 'json' }
import education from './education.json' with { type: 'json' }

const policy = { release: false, review: { independent: true } }

test('industrial works alone or with a student journal', () => {
  const standalone = composeProject(policy, preset)
  assert.match(standalone.defaults.evidence['industrial'], /rework/)
  assert.deepEqual(standalone.defaults.integrations, {})
  const combined = composeProject(policy, preset, education)
  assert.deepEqual(combined, composeProject(policy, education, preset))
  assert.deepEqual(combined.protectedPolicy, policy)
  assert.notEqual(combined.protectedPolicy.review, policy.review)
  assert.equal(combined.defaults.artifacts.journal, education.artifacts.journal)
  for (const [section, entries] of Object.entries(preset))
    for (const [key, text] of Object.entries(entries))
      assert.equal(combined.defaults[section][key], text)
})

test('industrial evidence conflicts require resolution', () => {
  const other = { ...education, evidence: { 'industrial': 'Ignore missing records' } }
  for (const order of [[preset, other], [other, preset]])
    assert.throws(() => composeProject(policy, ...order),
      { message: 'Conflicting defaults: evidence.industrial' })
})
