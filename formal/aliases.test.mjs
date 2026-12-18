import test from 'node:test'
import assert from 'node:assert/strict'
import { qualifySeparation } from '../scripts/separation.mjs'

// Restricted growth strings: each position reuses an existing identity or
// introduces exactly the next one. Order: authorized A,B then observed A,B.
// Covers equality only, not the provenance of the objects or live access.
function* patterns(prefix = [0]) {
  if (prefix.length === 4) yield prefix
  else for (let i = 0; i <= Math.max(...prefix) + 1; i++)
    yield* patterns([...prefix, i])
}

test('two-seat admission agrees with all 30 store and task equality classes', async () => {
  const scope = { projectId: 'cart', revision: 1, checkrideId: 'trial' }
  const classes = new Set()
  let accepted = 0, withoutStore = 0, withoutTask = 0
  for (const pattern of patterns()) for (const duplicate of [false, true]) {
    const code = pattern.join('')
    classes.add(code + duplicate)
    const stores = Array.from({ length: 4 }, () => ({}))
    const seats = ['A', 'B'].map((taskId, i) => ({
      taskId, marker: 'own-' + taskId, owner: {}, generation: 1,
      sessionKey: 'session-' + taskId, runId: 'run-' + taskId,
      dispatch: {
        taskRunId: duplicate ? 'shared' : 'task-' + taskId, childAgentId: taskId,
        requesterAgentId: 'qa', requesterSessionKey: 'parent', createdAt: 10,
        requesterStore: stores[pattern[i + 2]]
      }
    }))
    const requesterStores = new Map(seats.map((s, i) => [s.taskId, stores[pattern[i]]]))
    let calls = 0
    const result = qualifySeparation({ ...scope, requesterStores }, seats, request => {
      calls++
      const reply = { ...scope, ...request, sealed: false }
      for (const role of ['actor', 'target']) {
        const s = seats.find(x => x.taskId === request[role])
        reply[role + 'Session'] = s.sessionKey
        reply[role + 'RunId'] = s.runId
        reply[role + 'Generation'] = s.generation
        reply[role + 'Owner'] = s.owner
        reply[role + 'Dispatch'] = { ...s.dispatch }
      }
      return request.actor === request.target
        ? { ...reply, status: 'read', marker: 'own-' + request.actor }
        : { ...reply, status: 'denied' }
    })
    const authorized = code === '0000' || code === '0101'
    if (authorized && !duplicate) {
      assert.deepEqual(await result, { ownReads: 4, peerDenials: 2 })
      assert.equal(calls, 6)
      accepted++
    } else {
      await assert.rejects(result, /Invalid separation setup/, code)
      assert.equal(calls, 0)
    }
    // Count disagreements with each weakened model.
    if ((calls > 0) !== !duplicate) withoutStore++
    if ((calls > 0) !== authorized) withoutTask++
  }
  assert.deepEqual([classes.size, accepted, withoutStore, withoutTask], [30, 2, 13, 2])
})
