import test from 'node:test'
import assert from 'node:assert/strict'
import { admit, triggers, allowed } from './policy.mjs'

test('protected roster and minima survive student additions', () => {
  const board = ['clock','calendar','units'].map(id => ({ id, kind:'agent' }))
  const policy = { required:['clock','calendar'] }
  assert.equal(admit(board, policy).size, 3)
  assert.throws(() => admit(board.slice(1), policy), /missing/)
  assert.throws(() => admit(board, { ...policy, minimum:4 }), /below/)
  assert.throws(() => admit([...board, board[0]], policy), /duplicate/)
  assert.throws(() => admit([...board, { id:'teacher', kind:'human' }], policy), /agents/)
})

test('manual, PR, milestone, inclusive threshold and student flag are independent', () => {
  for (const key of ['manual','pr','milestone','studentFlag']) {
    assert.deepEqual(triggers({ [key]:true }, 10).reasons, [key])
  }
  assert.deepEqual(triggers({ change:9 }, 10).reasons, [])
  assert.deepEqual(triggers({ change:10, pr:true }, 10), { reasons:['pr','threshold'], depth:'deep' })
})

test('reviewers never fix; students direct a separate implementer and personally merge', () => {
  assert.ok(allowed('reviewer','recommend'))
  assert.ok(allowed('implementer','implement'))
  assert.ok(allowed('student','mergePersonally'))
  assert.ok(allowed('student','directImplementation'))
  for (const role of ['student','reviewer','implementer']) assert.ok(!allowed(role,'autoMerge'))
  for (const action of ['implement','fix','mergePersonally']) assert.ok(!allowed('reviewer',action))
})
