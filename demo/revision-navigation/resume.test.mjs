import test from 'node:test'
import assert from 'node:assert/strict'
import { draftState, roleKey } from './resume.mjs'
import { forkHistory } from './fork.mjs'

test('restore only an exact learner draft', () => {
  const read = value => draftState({ getItem: k => k === roleKey ? null : value })
  assert.equal(read(null).status, 'empty')
  for (const limit of ['240', '300']) {
    const { record } = read(forkHistory(limit))
    assert.equal(record.revision, 'B2')
    assert.ok(record.authoring.includes(limit + ' ms'))
  }
  assert.deepEqual(read('corrupt'), { status: 'unavailable' })
  assert.deepEqual(draftState(null), { status: 'unavailable' })
})

test('revoked and unknown roles never read saved content', () => {
  for (const role of ['viewer', '', 'other']) {
    const reads = []
    const state = draftState({ getItem(k) { reads.push(k); return role } })
    assert.deepEqual(reads, [roleKey])
    assert.deepEqual(state, { status: 'restricted' })
  }
})
