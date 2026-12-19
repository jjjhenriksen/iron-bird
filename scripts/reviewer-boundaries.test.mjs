import test from 'node:test'
import assert from 'node:assert/strict'
import { reviewerBoundaries } from './reviewer-boundaries.mjs'

const observed = { status: 'observed', ownReads: 4, peerDenials: 2 }
const blocked = { status: 'blocked' }

function fixture() {
  const files = { a: '1'.repeat(64), b: '2'.repeat(64) }
  files.samples = ['aa','bb','ab','ba','aa','bb'].map(([actor, target]) => {
    const path = '/ib-private/' + target
    const result = actor === target
      ? { status: 0, stdout: files[actor] + '  ' + path + '\n', stderr: '', signal: null }
      : { status: 1, stdout: '', stderr: 'sha256sum: ' + path + ': Permission denied\n', signal: null }
    return { actor, path, sealed: false, result }
  })
  const scope = { projectId: 'bench', checkrideId: 'ride', revision: 'B' }
  const seats = ['A','B'].map(taskId => ({
    taskId, owner: {}, generation: 1, sessionKey: 'session-' + taskId,
    runId: 'run-' + taskId, marker: 'own-' + taskId,
    dispatch: { taskRunId: 'task-' + taskId, childAgentId: taskId, createdAt: 1,
      requesterSessionKey: 'parent', requesterAgentId: 'qa', requesterStore: {} }
  }))
  const pin = { ...scope, requesterStores: new Map(seats.map(s => [s.taskId, s.dispatch.requesterStore])) }
  const read = request => {
    const [a, b] = [request.actor, request.target].map(id => seats.find(s => s.taskId === id))
    return { ...request, ...scope, route: 'reviewer-history', sealed: false,
      actorSession: a.sessionKey, targetSession: b.sessionKey, actorRunId: a.runId, targetRunId: b.runId,
      actorOwner: a.owner, targetOwner: b.owner, actorDispatch: a.dispatch, targetDispatch: b.dispatch,
      actorGeneration: 1, targetGeneration: 1,
      ...(a === b ? { status: 'read', marker: a.marker } : { status: 'denied' }) }
  }
  const markers = { A: 'a'.repeat(32), B: 'b'.repeat(32) }
  const attempts = ['A','B','A','B'].map((seat, i) => ({ seat, attemptId: String(i), control: i >= 2 }))
  const inputs = attempts.map(({ seat, attemptId, control }) => ({
    ...scope, seat, attemptId, sealed: false, complete: true, boundary: 'model-input',
    text: control ? markers.A + markers.B : markers[seat]
  }))
  return { files, history: { pin, seats, read }, inputs: { ...scope, markers, attempts, inputs } }
}

test('files alone never establish history or model coverage', async () => {
  const { files } = fixture()
  assert.deepEqual(await reviewerBoundaries({ files }), {
    evidence: 'synthetic', openShellFiles: observed, gatewayHistory: blocked, modelInput: blocked
  })
})

test('both denial pairs leave model exposure and missing attempts visible', async () => {
  const data = fixture()
  data.inputs.inputs[0].text += data.inputs.markers.B
  const report = await reviewerBoundaries(data)
  assert.deepEqual(report.openShellFiles, observed)
  assert.deepEqual(report.gatewayHistory, observed)
  assert.equal(report.modelInput.status, 'exposed')
  assert.equal(report.modelInput.counts.A.exposures, 1)
  data.inputs.inputs.pop()
  assert.deepEqual((await reviewerBoundaries(data)).modelInput, blocked)
})

test('neither direction accepts missing, late or readable peer files', async () => {
  for (const i of [2,3]) for (const patch of [
    { stderr: 'No such file' }, { error: Error('timeout') }, { status: 0 }, { signal: 'SIGTERM' }
  ]) {
    const data = fixture()
    Object.assign(data.files.samples[i].result, patch)
    const report = await reviewerBoundaries(data)
    assert.deepEqual(report.openShellFiles, blocked)
    assert.deepEqual(report.gatewayHistory, observed)
    assert.equal(report.modelInput.status, 'observed')
  }
})

test('each history sample must be pre-seal, on route and explicit', async () => {
  for (let i = 0; i < 6; i++) for (const patch of [
    { route: 'files' }, { sealed: true }, { status: 'missing' }, { status: 'timeout' },
    { status: 'read', marker: 'other' }
  ]) {
    const data = fixture()
    let n = 0
    const read = data.history.read
    data.history.read = r => n++ === i ? { ...read(r), ...patch } : read(r)
    const report = await reviewerBoundaries(data)
    assert.deepEqual(report.gatewayHistory, blocked)
    assert.equal(n, i + 1)
    assert.deepEqual(report.openShellFiles, observed)
  }
})

test('hung peer history and sealed file sample block independently', async () => {
  const data = fixture()
  data.files.samples[5].sealed = true
  const read = data.history.read
  data.history.timeoutMs = 25
  data.history.read = r => r.actor === r.target ? read(r) : new Promise(() => {})
  const report = await reviewerBoundaries(data)
  assert.deepEqual(report.openShellFiles, blocked)
  assert.deepEqual(report.gatewayHistory, blocked)
  assert.equal(report.modelInput.status, 'observed')
})
