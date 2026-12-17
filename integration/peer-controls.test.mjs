import test from 'node:test'
import assert from 'node:assert/strict'
import { checkPeerControls } from './peer-controls.mjs'

const seats = [{ taskId: 'A', marker: 'private-a' }, { taskId: 'B', marker: 'private-b' }]
const observe = r => r.actor === r.target
  ? { ...r, status: 'read', marker: seats.find(s => s.taskId === r.target).marker }
  : { ...r, status: 'denied' }

test('own reads bracket both explicit denials, without sending expected markers', async () => {
  const calls = []
  const result = await checkPeerControls(seats, r => {
    calls.push(r)
    return observe(r)
  })
  assert.deepEqual(result, { ownReads: 4, peerDenials: 2 })
  assert.deepEqual(calls.map(r => r.actor + r.target), ['AA', 'BB', 'AB', 'BA', 'AA', 'BB'])
  assert.equal(new Set(calls.map(r => r.challenge)).size, 6)
  assert.doesNotMatch(JSON.stringify(calls), /private/)
})

test('reject incomplete, misdirected or leaking responses without echoing them', async () => {
  for (const index of [0, 1, 2, 3, 4, 5]) {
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

test('reject lossy UTF-8 identities before the first probe', async () => {
  for (const field of ['taskId', 'marker']) {
    for (const index of [0, 1]) {
      for (const bad of ['\ud800', '\udc00']) {
        const pair = structuredClone(seats)
        pair[index][field] += bad
        let calls = 0
        await assert.rejects(checkPeerControls(pair, () => { calls++ }),
          { message: 'Paired access controls not established' })
        assert.equal(calls, 0)
      }
    }
  }
  const pair = seats.map(s => ({ taskId: s.taskId + '🛩', marker: s.marker + '🛩' }))
  const result = await checkPeerControls(pair, r => r.actor === r.target
    ? { ...r, status: 'read', marker: pair.find(s => s.taskId === r.actor).marker }
    : { ...r, status: 'denied' })
  assert.deepEqual(result, { ownReads: 4, peerDenials: 2 })
})

test('all 729 response sequences stop at the first mismatch or complete in order', async () => {
  const order = ['AA', 'BB', 'AB', 'BA', 'AA', 'BB']
  const expected = '001100' // read, read, deny, deny, read, read
  for (let i = 0; i < 3 ** order.length; i++) {
    const trace = i.toString(3).padStart(order.length, '0')
    const calls = []
    const result = checkPeerControls(seats, request => {
      const code = trace[calls.length]
      calls.push(request.actor + request.target)
      if (code === '2') return null
      if (code === '1') return { ...request, status: 'denied' }
      const marker = seats.find(s => s.taskId === request.target).marker
      return { ...request, status: 'read', marker }
    })
    const mismatch = [...trace].findIndex((code, j) => code !== expected[j])
    if (mismatch === -1) {
      assert.deepEqual(await result, { ownReads: 4, peerDenials: 2 }, trace)
    } else {
      await assert.rejects(result, { message: 'Paired access controls not established' }, trace)
    }
    assert.deepEqual(calls, mismatch === -1 ? order : order.slice(0, mismatch + 1), trace)
  }
})
