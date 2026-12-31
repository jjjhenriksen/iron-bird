import test from 'node:test'
import assert from 'node:assert/strict'
import { qualifySeparation, reviewerHistoryPolicy } from './separation.mjs'

const scope = { projectId: 'cart', revision: 2, checkrideId: 'trial' }
const owners = { A: {}, B: {} }
const requesterStore = {}
const pin = { ...scope, requesterStores: new Map([['A', requesterStore], ['B', requesterStore]]) }
const dispatch = key => ({
  taskRunId: 'task-' + key, childAgentId: key, createdAt: 10,
  requesterSessionKey: 'parent', requesterAgentId: 'qa', requesterStore
})
const seats = ['A', 'B'].map(taskId => ({
  taskId, dispatch: dispatch(taskId), owner: owners[taskId], runId: 'run-' + taskId, generation: taskId === 'A' ? 0 : 2,
  sessionKey: 'session-' + taskId, marker: 'own-' + taskId }))
const observe = r => ({ ...scope, ...r, sealed: false,
  actorDispatch: dispatch(r.actor), targetDispatch: dispatch(r.target),
  actorOwner: owners[r.actor], targetOwner: owners[r.target],
  actorRunId: 'run-' + r.actor, targetRunId: 'run-' + r.target,
  actorGeneration: r.actor === 'A' ? 0 : 2, targetGeneration: r.target === 'A' ? 0 : 2,
  actorSession: 'session-' + r.actor,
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
    { actorRunId: 'new' }, { targetRunId: 'new' }, { actorGeneration: 3 }, { targetGeneration: 3 },
    { actorRunId: undefined }, { targetRunId: undefined },
    { actorGeneration: undefined }, { targetGeneration: undefined },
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

test('missing or duplicate execution identity blocks even the first probe', async () => {
  let calls = 0
  for (const patch of [{ runId: undefined }, { runId: 'run-B' }, { generation: undefined },
    { generation: -1 }, { generation: 0.5 }, { generation: '0' }]) {
    await assert.rejects(qualifySeparation(pin, [{ ...seats[0], ...patch }, seats[1]],
      () => { calls++ }), /Invalid separation setup/)
  }
  assert.equal(calls, 0)
})

test('bilateral samples detect a persistent change but cannot exclude rollback', async () => {
  for (const seat of seats) {
    for (const rollback of [false, true]) {
      let generation = seat.generation
      const trace = []
      const result = qualifySeparation(pin, seats, r => {
        const reply = observe(r)
        if (r.actor === seat.taskId) reply.actorGeneration = generation
        if (r.target === seat.taskId) reply.targetGeneration = generation
        if (r.actor !== r.target) {
          trace.push(generation)
          if (r.actor === 'A') {
            trace.push(++generation)
            if (rollback) generation = seat.generation
          }
        }
        return reply
      })
      if (rollback) assert.deepEqual(await result, { ownReads: 4, peerDenials: 2 })
      else await assert.rejects(result, /not established/)
      const g = seat.generation
      assert.deepEqual(trace, [g, g + 1, rollback ? g : g + 1])
    }
  }
})

test('each observation requires the original actor and target owner references', async () => {
  for (const side of ['actor', 'target']) {
    for (const replace of [() => undefined, key => structuredClone(owners[key]),
      key => owners[key === 'A' ? 'B' : 'A']]) {
      for (let i = 0; i < 6; i++) {
        let calls = 0
        await assert.rejects(qualifySeparation(pin, seats, r => {
          assert.deepEqual(Object.keys(r).sort(), ['actor', 'challenge', 'target'])
          const reply = observe(r)
          if (calls++ === i) reply[side + 'Owner'] = replace(r[side])
          return reply
        }), /not established/)
        assert.equal(calls, i + 1)
      }
    }
  }
})

test('missing, primitive or shared owners prevent all reads', async () => {
  let calls = 0
  for (const owner of [undefined, null, 'A', 1, owners.B]) {
    await assert.rejects(qualifySeparation(pin, [{ ...seats[0], owner }, seats[1]],
      () => { calls++ }), /Invalid separation setup/)
  }
  assert.equal(calls, 0)
})

test('retained owner cannot mask dispatch drift or missing fields at any sample', async () => {
  for (const field of Object.keys(dispatch('A'))) {
    const changed = field === 'createdAt' ? 11 : field === 'requesterStore' ? {} : 'other'
    for (const side of ['actor', 'target']) {
      for (let i = 0; i < 6; i++) {
        for (const value of [changed, undefined]) {
          let calls = 0
          await assert.rejects(qualifySeparation(pin, seats, r => {
            const reply = observe(r)
            if (calls++ === i) reply[side + 'Dispatch'][field] = value
            return reply
          }), /not established/)
          assert.equal(calls, i + 1)
        }
      }
    }
  }
})

test('dispatch is required before reads and detached from mutable host records', async () => {
  let calls = 0
  for (const field of Object.keys(dispatch('A'))) {
    const incomplete = { ...seats[0], dispatch: { ...dispatch('A'), [field]: undefined } }
    await assert.rejects(qualifySeparation(pin, [incomplete, seats[1]], () => { calls++ }),
      /Invalid separation setup/)
  }
  assert.equal(calls, 0)
  const a = { ...seats[0], dispatch: dispatch('A') }
  await assert.rejects(qualifySeparation(pin, [a, seats[1]], r => {
    a.dispatch.createdAt++
    return { ...observe(r), actorDispatch: a.dispatch }
  }), /not established/)
})

test('independent task pins reject consistently wrong stores before probing', async () => {
  const other = {}
  const separate = [seats[0], { ...seats[1], dispatch: { ...dispatch('B'), requesterStore: other } }]
  const trusted = new Map([['A', requesterStore], ['B', other]])
  const read = r => {
    const reply = observe(r)
    for (const side of ['actor', 'target'])
      reply[side + 'Dispatch'].requesterStore = trusted.get(r[side])
    return reply
  }
  assert.deepEqual(await qualifySeparation({ ...scope, requesterStores: trusted }, separate, read),
    { ownReads: 4, peerDenials: 2 })
  let calls = 0
  for (const requesterStores of [
    new Map([['A', {}], ['B', {}]]), new Map([['A', other], ['B', requesterStore]]),
    pin.requesterStores, new Map([['A', requesterStore]]), undefined, {}
  ]) {
    await assert.rejects(qualifySeparation({ ...scope, requesterStores }, separate,
      r => { calls++; return read(r) }), /Invalid separation setup/)
  }
  assert.equal(calls, 0)
})

test('duplicate task runs block before reads even when both observations agree', async () => {
  const shared = seats.map(s => ({ ...s, dispatch: { ...s.dispatch, taskRunId: 'shared' } }))
  let calls = 0
  await assert.rejects(qualifySeparation(pin, shared, r => {
    calls++
    const result = observe(r)
    result.actorDispatch.taskRunId = result.targetDispatch.taskRunId = 'shared'
    return result
  }), /Invalid separation setup/)
  assert.equal(calls, 0)
})

function policyHost({ change = current => current, read } = {}) {
  const accesses = []
  const reads = []
  const records = new Map(seats.map(seat => [seat.taskId, seat]))
  const markers = new Map(seats.map(seat => [seat.sessionKey, seat.marker]))
  const policy = reviewerHistoryPolicy(pin, seats, ({ actor, target, checkrideId, signal }, use) => {
    accesses.push(actor + target)
    const a = records.get(actor)
    return use(change({ ...scope, checkrideId, sealed: false, actor: a, target: records.get(target),
      async readOwnMarker(s) {
        assert.equal(s, signal)
        reads.push(a.sessionKey)
        return read ? read(s) : markers.get(a.sessionKey)
      } }))
  })
  return { policy, accesses, reads }
}

test('host policy reads only own history and returns explicit bilateral refusals', async () => {
  const { policy, accesses, reads } = policyHost()
  assert.deepEqual(await qualifySeparation(pin, seats, (r, s) => policy(owners[r.actor], r, s)),
    { ownReads: 4, peerDenials: 2 })
  assert.deepEqual(accesses, ['AA', 'BB', 'AB', 'BA', 'AA', 'BB'])
  assert.deepEqual(reads, ['session-A', 'session-B', 'session-A', 'session-B'])
})

test('unknown principals and targets cannot reach the host transaction', async () => {
  const { policy, accesses } = policyHost()
  const signal = new AbortController().signal
  for (const [owner, actor, target] of [[{}, 'A', 'A'], [owners.A, 'B', 'B'], [owners.A, 'A', 'C']])
    await assert.rejects(policy(owner, { actor, target, challenge: 'synthetic' }, signal), /unavailable/)
  assert.deepEqual(accesses, [])
})

test('stale live bindings and a sealed review cannot reach storage', async () => {
  for (const change of [
    c => ({ ...c, sealed: true }),
    c => ({ ...c, revision: 3 }),
    c => ({ ...c, actor: { ...c.actor, generation: 1 } }),
    c => ({ ...c, target: { ...c.target, owner: {} } }),
    c => ({ ...c, target: { ...c.target, dispatch: { ...c.target.dispatch, requesterStore: {} } } }),
  ]) {
    const { policy, reads } = policyHost({ change })
    await assert.rejects(policy(owners.A, { actor: 'A', target: 'B', challenge: 'synthetic' },
      new AbortController().signal), /unavailable/)
    await assert.rejects(policy(owners.A, { actor: 'A', target: 'A', challenge: 'synthetic' },
      new AbortController().signal), /unavailable/)
    assert.deepEqual(reads, [])
  }
})

test('missing marker, read failure and cancellation are not policy denials', async () => {
  const request = { actor: 'A', target: 'A', challenge: 'synthetic' }
  for (const read of [() => undefined, () => { throw Error('read failed') }]) {
    const { policy } = policyHost({ read })
    await assert.rejects(policy(owners.A, request, new AbortController().signal))
  }
  const controller = new AbortController()
  const { policy } = policyHost({ read: () => { controller.abort(); return 'own-A' } })
  await assert.rejects(policy(owners.A, request, controller.signal), { name: 'AbortError' })
})
