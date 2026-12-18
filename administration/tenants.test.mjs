import test from 'node:test'
import assert from 'node:assert/strict'
import { tenantRegistry } from './tenants.mjs'

function seed(registry, name) {
  const host = registry.provision(name, 'flight')
  const teacher = host.issue('instructor', 'T')
  const learner = host.issue('learner', 'L')
  host.service.edit(teacher, { criteria: [name] })
  const read = () => host.service.attempt(learner, { attemptId: 'one' })
  return { host, teacher, learner, read, first: read() }
}

test('retire one namespace without reopening by name or disturbing its sibling', () => {
  const registry = tenantRegistry()
  const a = seed(registry, 'north')
  const b = seed(registry, 'south')
  assert.deepEqual(a.first.rubric.criteria, ['north'])
  assert.deepEqual(b.first.rubric.criteria, ['south'])
  assert.throws(() => b.host.service.edit(a.teacher, { criteria: ['cross'] }), /Forbidden/)
  const receipt = a.host.retire()
  for (const name of ['north', 'NORTH'])
    assert.throws(() => registry.provision(name, 'flight'), /Reserved/)
  assert.throws(a.read, /Forbidden/)
  assert.throws(() => a.host.service.edit(a.teacher, { criteria: ['late'] }), /Forbidden/)
  assert.throws(() => a.host.issue('learner', 'L'), /Inactive/)
  assert.equal(b.read(), b.first)
  assert.equal(b.host.service.edit(b.teacher, { criteria: ['new'] }).revision, 2)
  a.host.restore(receipt)
  assert.throws(a.read, /Forbidden/)
  const fresh = a.host.issue('learner', 'L')
  assert.equal(a.host.service.attempt(fresh, { attemptId: 'one' }), a.first)
})

test('restore requires the exact receipt for this namespace and retirement cycle', () => {
  const registry = tenantRegistry()
  const a = seed(registry, 'north').host
  const b = seed(registry, 'south').host
  const old = a.retire()
  a.restore(old)
  const current = a.retire()
  for (const wrong of [old, b.retire(), { ...current }, 'north', null]) {
    assert.throws(() => a.restore(wrong), /Invalid/)
    assert.throws(() => a.issue('learner', 'L'), /Inactive/)
  }
  a.restore(current)
  assert.throws(() => a.restore(current), /Invalid/)
})
