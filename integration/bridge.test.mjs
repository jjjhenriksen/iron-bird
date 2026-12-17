import test from 'node:test'
import assert from 'node:assert/strict'
import { collect } from './bridge.mjs'

function board() {
  const sealed = []
  return { sessions: ['a','b'].map(reviewerId => ({ reviewerId, sessionId: reviewerId,
    scope: 'synthetic', revision: 1 })), seal: (...args) => sealed.push(args),
    reveal: () => { assert.equal(sealed.length, 2); return sealed } }
}
const host = ({ taskId, reviewerId, revision, pin }) => ({ taskId, reviewerId, revision, pin,
  peerAccess:'denied', denialHash:hash(String(reviewerId)), deniedAt:new Date().toISOString(),
  fresh: true, isolated: true, readOnly: true, externalSessionId: 'session-' + reviewerId,
  runId: 'private-' + reviewerId, findings: [{ id: reviewerId, text: 'synthetic', extra: 'private-data' }] })

test('seal before reveal and omit raw host identifiers', async () => {
  const result = await collect(board(), 'sample', host)
  assert.equal(result.receipts.length, 2)
  assert.doesNotMatch(JSON.stringify(result), /private-|session-/)
})
test('reject untrusted or reused receipts', async () => {
  for (const override of [{ revision: '1' }, { pin: 'wrong' }, { readOnly: false },
    { isolated: false }, { fresh: false }, { runId: 'same' }, { externalSessionId: 'same' }]) {
    await assert.rejects(collect(board(), 'sample', req => ({ ...host(req), ...override })), /receipt/)
  }
})

test('require explicit host data before sealing any incomplete receipt', async () => {
  for (const key of Object.keys(host({}))) {
    for (const mode of ['missing', 'inherited', 'accessor']) {
      const b = board()
      let sealed = false
      b.seal = () => { sealed = true }
      await assert.rejects(collect(b, 'sample', req => {
        const receipt = host(req)
        const value = receipt[key]
        delete receipt[key]
        if (mode === 'inherited') Object.setPrototypeOf(receipt, { [key]: value })
        if (mode === 'accessor') Object.defineProperty(receipt, key, { get: () => value })
        return receipt
      }), /receipt/, mode + ': ' + key)
      assert.equal(sealed, false)
    }
  }
})

import { createCheckride } from '../packages/checkride/index.mjs'
import { createHash } from 'node:crypto'
const hash = text => createHash('sha256').update(text).digest('hex')
const required = ['time','dates']
const pinned = () => createCheckride({ schemaVersion:1, projectId:'flight', id:'check',
  revision:1, scope:'A', reviewers:required.map(id => ({ id, kind:'agent' })) },
  { required, pin:hash('sample') })
const answer = req => ({ ...req, fresh:true, isolated:true, readOnly:true, findings:[],
  externalSessionId:'synthetic-session-'+req.reviewerId, runId:'synthetic-run-'+req.reviewerId,
  peerAccess:'denied', denialHash:hash(req.reviewerId), deniedAt:new Date().toISOString() })

test('pinned Checkride accepts only task-bound peer denial evidence', async () => {
  const result = await collect(pinned(), 'sample', answer)
  assert.equal(result.receipts.length, 2)
  assert.doesNotMatch(JSON.stringify(result), /synthetic-session-|synthetic-run-/)
  for (const patch of [{ taskId:'other' }, { peerAccess:'allowed' }, { denialHash:'raw' },
    { deniedAt:new Date(0).toISOString() }, { denialHash:hash('same') }]) {
    await assert.rejects(collect(pinned(), 'sample', req => ({ ...answer(req), ...patch })))
  }
})

import { dispatchReview } from './dispatch.mjs'
import { triggers } from '../packages/checkride/index.mjs'

test('dispatch carries policy depth and independent reason lists to each reviewer', async () => {
  const reviewers = ['a', 'b'].map(id => ({ id, kind: 'agent' }))
  const spec = { schemaVersion: 1, id: 'flight', projectId: 'sample', revision: 1, scope: 'time', reviewers }
  const policy = { threshold: 10, required: ['a', 'b'], minimum: 2 }
  for (const signals of [{ pr: true }, { change: 10 }, { pr: true, change: 10 }]) {
    const expected = triggers(signals, policy.threshold)
    const seen = []
    const result = await dispatchReview(spec, policy, signals, 'sample', task => {
      assert.deepEqual({ depth: task.depth, reasons: task.reasons }, expected)
      seen.push(task.reviewerId)
      task.reasons.length = 0
      return host(task)
    })
    assert.deepEqual(seen, ['a', 'b'])
    assert.equal(result.receipts.length, 2)
  }
  const attempt = overrides => dispatchReview(spec, { ...policy, ...overrides },
    { pr: true }, 'sample', () => assert.fail('unexpected dispatch'))
  assert.deepEqual(await dispatchReview(spec, policy, {}, 'sample', assert.fail), { skipped: true })
  await assert.rejects(attempt({ minimum: 3 }), /below instructor minimum/)
  await assert.rejects(attempt({ required: ['c'] }), /missing specialist/)
  await assert.rejects(attempt({ pin: hash('other') }), /Snapshot mismatch/)
})

for (const [when, offset, valid] of [
  ['before dispatch', 1, false], ['at dispatch', 2, true],
  ['at seal', 3, true], ['after seal', 4, false]
]) {
  test(`second reviewer denial ${when}: ${valid ? 'accept' : 'reject before reveal'}`, async t => {
    const start = Date.UTC(2026, 11, 16)
    t.mock.timers.enable({ apis:['Date'], now:start })
    const b = pinned()
    const calls = []
    const pending = collect(b, 'sample', req => {
      calls.push(Date.now() - start)
      assert.throws(b.reveal, /missing seals/)
      const reply = answer(req)
      if (calls.length === 1) {
        t.mock.timers.tick(2)
      } else {
        t.mock.timers.tick(1)
        reply.deniedAt = new Date(start + offset).toISOString()
      }
      return reply
    })
    if (valid) {
      assert.equal((await pending).receipts.length, 2)
      b.beginVerification()
      assert.equal(b.report().seals[1].sealedAt, new Date(start + 3).toISOString())
    } else {
      await assert.rejects(pending, /denial outside/)
      assert.throws(b.reveal, /missing seals/)
      assert.throws(b.report)
      assert.throws(b.instructorInbox)
    }
    assert.deepEqual(calls, [0, 2])
  })
}

test('bridge refuses lossy UTF-8 snapshots before dispatch', async () => {
  let calls = 0
  for (const text of ['\ud800', '\udfff']) {
    await assert.rejects(collect(board(), text, task => { calls++; return host(task) }), /snapshot/)
  }
  assert.equal(calls, 0)
  await collect(board(), '\ufffd\ud83d\ude80', host)
})

test('no first seal until every isolation receipt passes', async () => {
  for (const fault of [{ peerAccess:'allowed' }, { denialHash:hash('time') },
    { denialHash:'bad' }, { deniedAt:'2099-01-01T00:00:00.000Z' }, null, {}]) {
    const board = pinned()
    const order = []
    const tracked = { ...board, seal(...args) {
      order.push('seal')
      board.seal(...args)
    } }
    const attempt = collect(tracked, 'sample', task => {
      order.push(task.reviewerId)
      if (task.reviewerId === 'time') return answer(task)
      if (!fault) throw Error('runner unavailable')
      return { ...answer(task), ...fault }
    })
    if (fault && !Object.keys(fault).length) {
      await attempt
      assert.deepEqual(order, ['time','dates','seal','seal'])
    } else {
      await assert.rejects(attempt)
      assert.deepEqual(order, ['time','dates'])
    }
  }
})
