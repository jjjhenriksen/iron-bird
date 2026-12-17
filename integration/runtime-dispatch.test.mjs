import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { createRuntimeDispatch } from './runtime-dispatch.mjs'

const { publicKey, privateKey } = generateKeyPairSync('ed25519')
const required = ['time', 'dates']
const spec = { schemaVersion:1, id:'board', projectId:'flight', revision:1, scope:'dates',
  reviewers:required.map(id => ({ id, kind:'agent' })) }
const policy = { required, minimum:2, threshold:10 }
const hash = text => createHash('sha256').update(text).digest('hex')
const dispatch = run => createRuntimeDispatch({ run, publicKey })(spec, policy, { pr:true }, 'sample')

function signed({ taskId, reviewerId, revision, pin }, patch = {}, key = privateKey) {
  const payload = JSON.stringify({ taskId, reviewerId, revision, pin,
    fresh:true, isolated:true, readOnly:true, peerAccess:'denied',
    deniedAt:new Date().toISOString(), denialHash:hash(taskId),
    externalSessionId:'private-session-' + reviewerId, runId:'private-run-' + reviewerId,
    findings:[{ id:reviewerId, text:'synthetic', extra:'private-note' }], ...patch })
  const message = JSON.stringify(['iron-bird/isolation/v1', taskId, payload])
  return { payload, signature:sign(null, Buffer.from(message), key).toString('hex') }
}

test('construction and skipped reviews do not dispatch; missing trust fails closed', async () => {
  const run = assert.fail
  for (const options of [{ run }, { publicKey }, { run, publicKey:privateKey }]) {
    assert.throws(() => createRuntimeDispatch(options), /Trusted runner/)
  }
  const start = createRuntimeDispatch({ run, publicKey })
  assert.deepEqual(await start(spec, policy, {}, 'sample'), { skipped:true })
})

test('signed tasks follow coordinator policy and reveal only sanitized results', async () => {
  const seen = []
  const result = await dispatch(async task => {
    seen.push(task.reviewerId)
    assert.equal(task.pin, hash('sample'))
    assert.equal(task.depth, 'standard')
    assert.deepEqual(task.reasons, ['pr'])
    assert.equal('findings' in task, false)
    return signed(task)
  })
  assert.deepEqual(seen, required)
  assert.deepEqual(result.reveal.map(event => event.payload.text), ['synthetic','synthetic'])
  assert.deepEqual(result.receipts.map(r => r.runHash), required.map(id => hash('private-run-' + id)))
  assert.doesNotMatch(JSON.stringify(result), /private-|signature/)
})

test('reject unsigned, altered, foreign-key and replayed responses before further dispatch', async () => {
  const foreign = generateKeyPairSync('ed25519')
  const replay = signed({ taskId:'previous', reviewerId:'time', revision:1, pin:hash('sample') })
  for (const reply of [
    task => JSON.parse(signed(task).payload),
    task => {
      const response = signed(task)
      response.payload = response.payload.replace('synthetic','altered')
      return response
    },
    task => ({ ...signed(task, {}, foreign.privateKey), publicKey:foreign.publicKey }),
    () => replay,
    () => { throw Error('private-run') }
  ]) {
    let calls = 0
    await assert.rejects(dispatch(task => { calls++; return reply(task) }), /^Error: Host isolation receipt unavailable or unauthenticated$/)
    assert.equal(calls, 1)
  }
})

test('a signed but invalid second receipt prevents collective reveal', async () => {
  for (const patch of [{ isolated:false }, { readOnly:false }, { fresh:false }, { taskId:'other' },
    { peerAccess:'allowed' }, { denialHash:undefined }, { deniedAt:new Date(0).toISOString() },
    { externalSessionId:'private-session-time' }, { pin:hash('other') }]) {
    const seen = []
    await assert.rejects(dispatch(task => {
      seen.push(task.reviewerId)
      return signed(task, seen.length === 2 ? patch : {})
    }), /Unverified host receipt|isolation evidence|denial outside|SHA-256/)
    assert.deepEqual(seen, required)
  }
})
