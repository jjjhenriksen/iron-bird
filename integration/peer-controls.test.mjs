import test from 'node:test'
import assert from 'node:assert/strict'
import { checkPeerControls } from './peer-controls.mjs'

const seats = [{ taskId: 'A', marker: 'private-a' }, { taskId: 'B', marker: 'private-b' }]
const observe = r => r.actor === r.target
  ? { ...r, status: 'read', marker: seats.find(s => s.taskId === r.target).marker }
  : { ...r, status: 'denied' }

test('two own reads and both explicit denials, without sending expected markers', async () => {
  const calls = []
  const result = await checkPeerControls(seats, r => {
    calls.push(r)
    return observe(r)
  })
  assert.deepEqual(result, { ownReads: 2, peerDenials: 2 })
  assert.deepEqual(calls.map(r => r.actor + r.target), ['AA', 'BB', 'AB', 'BA'])
  assert.equal(new Set(calls.map(r => r.challenge)).size, 4)
  assert.doesNotMatch(JSON.stringify(calls), /private/)
})

test('reject incomplete, misdirected or leaking responses without echoing them', async () => {
  for (const index of [0, 1, 2, 3]) {
    for (const patch of [{ status: 'timeout' }, { status: 'missing' }, { target: 'other' },
      { actor: 'other' }, { challenge: 'old' }, { marker: 'private-leak' },
      { status: 'read', marker: 'private-other' }, null]) {
      let i = 0
      await assert.rejects(checkPeerControls(seats, r => {
        if (i++ !== index) return observe(r)
        if (!patch) throw Error('private-host-error')
        return { ...observe(r), ...patch }
      }), { message: 'Paired access controls not established' })
    }
  }
})

test('reject copied fixtures before probing', async () => {
  let called = false
  for (const patch of [{ marker: 'private-a' }, { taskId: 'A' }]) {
    await assert.rejects(checkPeerControls([seats[0], { ...seats[1], ...patch }], () => { called = true }))
  }
  assert.equal(called, false)
})
