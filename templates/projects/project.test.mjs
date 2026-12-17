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
