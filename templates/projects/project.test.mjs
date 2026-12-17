import test from 'node:test'
import assert from 'node:assert/strict'
import civil from './civil.json' with { type: 'json' }
import education from './education.json' with { type: 'json' }
import { composeProject } from './index.mjs'

const policy = { review: { distinctPrincipals: true }, physicalRun: false }

for (const [name, template] of Object.entries({ civil, education })) {
  test(name + ' works alone with all five required sections', () => {
    const project = composeProject(policy, template)
    assert.deepEqual(project.defaults, template)
    for (const key of ['artifacts', 'roles', 'methods', 'milestones', 'evidence'])
      assert.ok(Object.keys(project.defaults[key]).length)
    assert.deepEqual(project.protectedPolicy, policy)
  })
}

test('CR-003 retains both checklists in either order, without sharing policy state', () => {
  const project = composeProject(policy, civil, education)
  assert.deepEqual(project, composeProject(policy, education, civil))
  for (const section of Object.keys(civil))
    assert.deepEqual(project.defaults[section], {...civil[section], ...education[section]})
  assert.match(project.defaults.evidence.load, /duration/)
  assert.match(project.defaults.evidence.response, /student decision/)
  assert.deepEqual(project.protectedPolicy, policy)
  project.protectedPolicy.review.distinctPrincipals = false
  assert.equal(policy.review.distinctPrincipals, true)
})

test('shared suggestions coalesce; conflicts name the disputed entry in either order', () => {
  const shared = structuredClone(education)
  shared.roles.verifier = civil.roles.verifier
  assert.deepEqual(composeProject(policy, civil, shared), composeProject(policy, civil, education))
  shared.roles.verifier = 'Designer checks own calculations.'
  for (const pair of [[civil, shared], [shared, civil]])
    assert.throws(() => composeProject(policy, ...pair), /Conflicting defaults: roles\.verifier/)
})

test('templates cannot supply policy, executable settings or incomplete sections', () => {
  for (const patch of [{ protectedPolicy: {physicalRun:true} }, { permissions:['run'] },
    { methods:{run:{command:'execute'}} }, { evidence:{} }, { roles:undefined }])
    assert.throws(() => composeProject(policy, civil, {...education, ...patch}), TypeError)
  assert.throws(() => composeProject(undefined, civil), /protectedPolicy/)
  assert.throws(() => composeProject(policy), /template/)
  assert.equal(policy.physicalRun, false)
})

import aerospace from './aerospace.json' with { type: 'json' }

test('aerospace keeps simulation and measurement prompts distinct with or without education', () => {
  const rules = { ...policy, flight: false }
  const alone = composeProject(rules, aerospace)
  assert.deepEqual(alone.defaults, aerospace)
  const combined = composeProject(rules, aerospace, education)
  assert.deepEqual(combined, composeProject(rules, education, aerospace))
  assert.equal(combined.defaults.evidence.rationale, education.evidence.rationale)
  for (const { defaults, protectedPolicy } of [alone, combined]) {
    assert.deepEqual(protectedPolicy, rules)
    assert.match(defaults.artifacts.envelope, /bounds/)
    assert.match(defaults.artifacts['test-card'], /No flight authority/)
    assert.match(defaults.evidence.simulated, /model revision/)
    assert.match(defaults.evidence.observed, /independent measurement records/)
    assert.match(defaults.evidence.observed, /unknown/)
  }
  assert.throws(() => composeProject(rules, { ...aerospace, flight: true }), /Unexpected template field/)
})

import mechanical from './mechanical.json' with { type: 'json' }

test('mechanical retains the selected drawing and inspection questions with education', () => {
  const selected = structuredClone(mechanical)
  selected.artifacts.drawing = 'D1 revision B: bore 10.00 ± 0.05 mm'
  assert.deepEqual(composeProject(policy, mechanical).defaults, mechanical)
  for (const inputs of [[selected], [selected, education], [education, selected]]) {
    const { defaults, protectedPolicy } = composeProject(policy, ...inputs)
    assert.equal(defaults.artifacts.drawing, 'D1 revision B: bore 10.00 ± 0.05 mm')
    assert.match(defaults.artifacts.material, /lot/)
    assert.match(defaults.artifacts.fit, /tolerances/)
    assert.equal(defaults.methods['inspection-plan'], mechanical.methods['inspection-plan'])
    assert.match(defaults.methods['inspection-plan'], /uncertainty.*decision rule.*\?/)
    assert.match(defaults.evidence.inspection, /does not declare conformity/)
    assert.deepEqual(protectedPolicy, policy)
    if (inputs.length > 1) assert.equal(defaults.artifacts.journal, education.artifacts.journal)
  }
  const conflict = structuredClone(education)
  conflict.artifacts.drawing = 'D1 revision C'
  assert.throws(() => composeProject(policy, selected, conflict), /Conflicting defaults: artifacts.drawing/)
})

import electrical from './electrical.json' with { type: 'json' }

test('electrical keeps the measurement reference and units without equipment authority', () => {
  const rules = { ...policy, energize: false, equipment: false }
  const selected = structuredClone(electrical)
  selected.artifacts.measurement = 'Divider B: TP2 relative to GND, DC mV'
  assert.deepEqual(composeProject(rules, electrical).defaults, electrical)
  for (const inputs of [[selected], [selected, education], [education, selected]]) {
    const { defaults, protectedPolicy } = composeProject(rules, ...inputs)
    assert.equal(defaults.artifacts.measurement, 'Divider B: TP2 relative to GND, DC mV')
    assert.match(defaults.artifacts.layout, /schematic nets/)
    assert.match(defaults.roles['circuit-reviewer'], /reference/)
    assert.match(defaults.milestones['measurement-review'], /No energization or equipment access/)
    assert.deepEqual(protectedPolicy, rules)
    if (inputs.length > 1) assert.equal(defaults.artifacts.journal, education.artifacts.journal)
  }
  for (const key of ['energize', 'equipment']) {
    assert.throws(() => composeProject(rules, { ...electrical, [key]: true }), /Unexpected template field/)
  }
})

import software from './software.json' with { type: 'json' }

test('software composes offline with education without granting release', () => {
  const rules = { release: false }
  assert.deepEqual(composeProject(rules, software).defaults, software)
  const combined = composeProject(rules, software, education)
  assert.deepEqual(combined, composeProject(rules, education, software))
  const { defaults, protectedPolicy } = combined
  assert.match(defaults.artifacts.api, /inputs, outputs/)
  assert.match(defaults.artifacts.snapshot, /source unavailable/)
  assert.match(defaults.evidence['test-record'], /snapshot digest/)
  assert.equal(defaults.artifacts.journal, education.artifacts.journal)
  assert.match(defaults.milestones['deployment-review'], /does not authorize release/)
  assert.deepEqual(protectedPolicy, { release: false })
  assert.throws(() => composeProject(rules, { ...software, release: true }), /Unexpected template field/)
})
