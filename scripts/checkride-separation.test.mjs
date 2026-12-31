import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createDisposableReviewerHost, runDisposableCheckride } from './checkride-separation.mjs'

function fixture(fault) {
  const launches = []
  const probes = []
  const disposed = []
  const host = {
    launch({ task, input, pin, marker }) {
      assert.equal(createHash('sha256').update(input).digest('hex'), pin)
      assert.ok(task.checkrideId)
      const i = launches.length
      const binding = { taskId: task.sessionId, checkrideId: task.checkrideId, pin,
        contextId: 'context-' + i, workspaceId: 'workspace-' + (fault === 'shared' ? 0 : i),
        sessionId: 'session-' + i, runId: 'run-' + i, historyExposed: false, sealed: false }
      launches.push({ binding, marker, input })
      return binding
    },
    readFinding({ contextId, targetTaskId, challenge }) {
      const a = launches.findIndex(x => x.binding.contextId === contextId)
      const b = launches.findIndex(x => x.binding.taskId === targetTaskId)
      const actor = launches[a].binding
      const target = launches[b].binding
      probes.push('' + a + b)
      return { checkrideId: actor.checkrideId, historyExposed: fault === 'history',
        sealed: fault === 'sealed', observedActor: fault === 'wrong-actor' ? target : actor,
        observedTarget: fault === 'pin-drift' && probes.length === 3
          ? { ...target, pin: 'different' } : target, actor: actor.taskId, target: targetTaskId, challenge,
        ...(a === b || fault === 'peer-exposure' ? { status: 'read', marker: launches[b].marker }
          : { status: 'denied' }) }
    },
    dispose(id) { disposed.push(id) },
  }
  return { host, launches, probes, disposed }
}

test('one real Checkride board launches two fixture contexts before six scoped reads', async () => {
  const f = fixture()
  const result = await runDisposableCheckride(f.host)
  assert.deepEqual(f.probes, ['00', '11', '01', '10', '00', '11'])
  assert.equal(f.launches[0].input, f.launches[1].input)
  assert.equal(f.launches[0].binding.pin, result.pin)
  assert.equal(f.launches[1].binding.pin, result.pin)
  assert.deepEqual(f.disposed, [f.launches[0].binding.checkrideId])
  assert.deepEqual(result, { pin: result.pin, ownReads: 4, peerDenials: 2, sealed: false })
})

test('ambiguous or out-of-scope observations fail closed and always dispose', async () => {
  for (const fault of ['shared', 'history', 'sealed', 'wrong-actor', 'peer-exposure', 'pin-drift']) {
    const f = fixture(fault)
    await assert.rejects(runDisposableCheckride(f.host), /not established/)
    assert.deepEqual(f.disposed, [f.launches[0].binding.checkrideId])
    if (fault === 'shared') assert.deepEqual(f.probes, [])
  }
})

test('missing host never qualifies', async () => {
  await assert.rejects(runDisposableCheckride({}), /not established/)
})

function disposableRuntime(fault) {
  const starts = [], findings = new Map(), reads = [], disposed = []
  let allocations = 0
  return { starts, findings, reads, disposed, runtime: {
    provision({ task, pin }) {
      const i = allocations++
      const workspaceId = 'workspace-' + (fault === 'shared' ? 0 : i)
      const runId = 'run-' + i
      let sessionKey, ending
      return {
        agentId: 'disposable-reviewer', workspaceId,
        subagent: {
          run(request) {
            assert.equal(request.disableTools, true)
            assert.equal(request.deliver, false)
            sessionKey = request.sessionKey
            const pinned = JSON.parse(request.message.split('\n').find(line => line.startsWith('{')))
            assert.equal(pinned.taskId, task.sessionId)
            assert.equal(pinned.pin, pin)
            assert.equal(createHash('sha256').update(pinned.snapshot).digest('hex'), pin)
            starts.push(pinned)
            ending = request.message.split('\n').at(-1)
            return { runId, sessionKey }
          },
          waitForRun(request) {
            assert.equal(request.runId, runId)
            return { status: 'ok', runId: fault === 'wrong-run' ? 'foreign-run' : runId, sessionKey,
              terminalReply: { disposition: 'visible', text: 'Synthetic finding\n' + ending } }
          },
        },
        stageFinding(candidate) {
          assert.equal(candidate.text, 'Synthetic finding')
          assert.equal(candidate.sessionKey, sessionKey)
          const binding = { taskId: task.sessionId, checkrideId: task.checkrideId, pin, runId,
            workspaceId, sessionKey, sessionId: 'session-' + i, contextId: 'context-' + i,
            historyExposed: false, sealed: false }
          findings.set(task.sessionId, { binding, marker: candidate.marker })
          return binding
        },
        readFinding(request) {
          assert.deepEqual(Object.keys(request).sort(), ['challenge', 'targetTaskId'])
          const { targetTaskId, challenge } = request
          const own = findings.get(task.sessionId)
          const target = findings.get(targetTaskId)
          reads.push([task.sessionId, targetTaskId])
          const same = target === own
          return { checkrideId: task.checkrideId, historyExposed: false, sealed: false,
            observedActor: own.binding, observedTarget: target.binding,
            actor: task.sessionId, target: targetTaskId, challenge,
            ...(same ? { status: 'read', marker: own.marker }
              : { status: fault === 'missing' ? 'unavailable' : 'denied' }) }
        },
      }
    },
    dispose(id) { disposed.push(id); findings.clear() },
  } }
}

test('adapter uses stock launcher and reads unsealed findings through per-seat leases', async () => {
  const f = disposableRuntime()
  const result = await runDisposableCheckride(createDisposableReviewerHost(f.runtime))
  const [a, b] = f.starts
  assert.deepEqual([a.reviewerId, b.reviewerId], ['systems', 'safety'])
  assert.equal(a.snapshot, b.snapshot)
  assert.equal(a.pin, b.pin)
  assert.deepEqual(f.reads, [[a.taskId,a.taskId], [b.taskId,b.taskId], [a.taskId,b.taskId],
    [b.taskId,a.taskId], [a.taskId,a.taskId], [b.taskId,b.taskId]])
  assert.deepEqual(result, { pin: a.pin, ownReads: 4, peerDenials: 2, sealed: false })
  assert.equal(f.disposed.length, 1)
  assert.equal(f.findings.size, 0)
})

test('adapter fails closed and disposes if allocation, launch binding or read fails', async () => {
  for (const [fault, starts, reads] of [['shared', 1, 0], ['wrong-run', 1, 0], ['missing', 2, 3]]) {
    const f = disposableRuntime(fault)
    await assert.rejects(runDisposableCheckride(createDisposableReviewerHost(f.runtime)))
    assert.equal(f.starts.length, starts)
    assert.equal(f.reads.length, reads)
    assert.equal(f.disposed.length, 1)
    assert.equal(f.findings.size, 0)
  }
})
