import test from 'node:test'
import assert from 'node:assert/strict'
import { qualifySeparation } from './separation.mjs'

const pin = { projectId: 'cart', revision: 2, checkrideId: 'trial' }
const seats = ['A', 'B'].map(taskId => ({ taskId, sessionKey: 'session-' + taskId, marker: 'own-' + taskId }))
const observe = r => ({ ...pin, ...r, sealed: false, actorSession: 'session-' + r.actor,
  targetSession: 'session-' + r.target, ...(r.actor === r.target
    ? { status: 'read', marker: 'own-' + r.actor } : { status: 'denied' }) })

test('synthetic session-bound controls bracket bilateral denials', async () => {
  const calls = []
  const counts = await qualifySeparation(pin, seats, r => {
    calls.push(r.actor + r.target)
    return observe(r)
  })
  assert.deepEqual(counts, { ownReads: 4, peerDenials: 2 })
  assert.deepEqual(calls, ['AA', 'BB', 'AB', 'BA', 'AA', 'BB'])
})

test('no credit for stale, misbound, sealed or missing observations', async () => {
  await assert.rejects(qualifySeparation(pin, seats.map(s => ({ ...s, sessionKey: 'same' })), observe))
  for (const patch of [{ revision: '2' }, { projectId: 'other' }, { checkrideId: 'old' },
    { sealed: true }, { sealed: undefined }, { actorSession: 'wrong' }, { targetSession: 'wrong' },
    { status: 'missing' }, { status: 'timeout' }]) {
    for (let i = 0; i < 6; i++) {
      let n = 0
      await assert.rejects(qualifySeparation(pin, seats, r =>
        n++ === i ? { ...observe(r), ...patch } : observe(r)), /not established/)
    }
  }
})

test('hung peer read is aborted, never counted as denial', async () => {
  let signal
  await assert.rejects(qualifySeparation(pin, seats, (r, s) => {
    if (r.actor === r.target) return observe(r)
    signal = s
    return new Promise(() => {})
  }, 50), /not established/)
  assert.equal(signal.aborted, true)
})
