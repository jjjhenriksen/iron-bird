import test from 'node:test'
import assert from 'node:assert/strict'
import { createCheckride } from './index.mjs'

const required = ['time', 'dates']
const spec = { schemaVersion:1, projectId:'flight', id:'check', revision:1, scope:'A',
  reviewers:required.map(id => ({ id, kind:'agent' })) }
const pin = 'a'.repeat(64)
function receipt({ sessionId, reviewerId, revision }) {
  const [runHash, sessionHash, denialHash] = Array.from(reviewerId === 'time' ? '123' : '456',
    c => c.repeat(64))
  return { taskId:sessionId, reviewerId, revision, pin, fresh:true, isolated:true, readOnly:true,
    runHash, sessionHash, denialHash, peerAccess:'denied', deniedAt:new Date().toISOString() }
}

test('pinned seals require the assigned task and timely denial before collecting findings', () => {
  const policy = { required, pin }
  const board = createCheckride(spec, policy)
  delete policy.pin
  const [a] = board.sessions
  const good = receipt(a)
  for (const bad of [null, good.runHash, ...Object.keys(good).map(key => ({ ...good, [key]:undefined })),
    ...[{ taskId:'wrong' }, { reviewerId:'dates' }, { revision:'1' }, { pin:'b'.repeat(64) },
      { isolated:false }, { fresh:false }, { readOnly:false }, { peerAccess:'allowed' },
      { denialHash:'raw' }, { deniedAt:new Date(0).toISOString() },
      { deniedAt:'2999-01-01T00:00:00.000Z' }].map(change => ({ ...good, ...change }))]) {
    assert.throws(() => board.seal(a.sessionId, [{ id:'f', text:'test' }], bad))
  }
  board.seal(a.sessionId, [{ id:'f', text:'test' }], good)
  assert.throws(() => board.reveal())
})

test('distinct host receipts survive export without raw identifiers', () => {
  const board = createCheckride(spec, { required, pin })
  const [a,b] = board.sessions
  const first = receipt(a)
  board.seal(a.sessionId, [], { ...first, externalSessionId:'private' })
  for (const key of ['runHash','sessionHash','denialHash']) {
    assert.throws(() => board.seal(b.sessionId, [], { ...receipt(b), [key]:first[key] }))
  }
  const second = receipt(b)
  board.seal(b.sessionId, [], second)
  second.denialHash = 'changed'
  board.reveal()
  board.beginVerification()
  const report = board.report()
  assert.deepEqual(report.seals[0].receipt, first)
  assert.equal(report.seals[1].receipt.denialHash, '6'.repeat(64))
  assert.doesNotMatch(JSON.stringify(report), /private/)
})

test('invalid pin cannot downgrade to a fixture; unpinned reports explicitly lack evidence', () => {
  for (const pin of [undefined, null, 'bad']) assert.throws(() => createCheckride(spec, { required, pin }))
  const board = createCheckride(spec, { required })
  for (const task of board.sessions) board.seal(task.sessionId, [])
  board.reveal()
  board.beginVerification()
  assert.equal(board.report().isolationEvidence, 'unattested')
})

test('pinned denial window includes both endpoints but not adjacent milliseconds', t => {
  let now
  t.mock.method(Date, 'now', () => now)
  for (const [seal, denial, accepted] of [
    [102,99,false], [102,100,true], [102,101,true], [102,102,true],
    [102,103,false], [100,100,true], [99,100,false]
  ]) {
    now = 100
    const board = createCheckride(spec, { required, pin })
    const [task] = board.sessions
    const evidence = { ...receipt(task), deniedAt:new Date(denial).toISOString() }
    now = seal
    const submit = () => board.seal(task.sessionId, [], evidence)
    if (accepted) assert.doesNotThrow(submit)
    else assert.throws(submit, /denial outside collection window/)
  }
})
