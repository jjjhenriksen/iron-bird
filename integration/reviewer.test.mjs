import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { reviewerLauncher } from './reviewer.mjs'

const snapshot = 'synthetic S1'
const pin = createHash('sha256').update(snapshot).digest('hex')
const task = { taskId: 't', reviewerId: 'statistics', scope: 'fit', revision: 1, snapshot, pin }

test('requests distinct tool-free runs without forwarding caller options', async () => {
  const calls = []
  const launch = reviewerLauncher({ run(request) {
    calls.push(request)
    return { sessionKey: request.sessionKey, runId: String(calls.length), isolated: true }
  } }, 'reviewer', pin)
  for (const taskId of ['t', 'u']) {
    const result = await launch({ ...task, taskId, disableTools: false, sessionKey: 'main',
      deliver: true, toolsAlsoAllow: ['sessions_history'], model: 'other' })
    const { sessionKey, message, idempotencyKey } = calls.at(-1)
    assert.match(sessionKey, /^agent:reviewer:subagent:[a-f0-9-]{36}$/)
    assert.deepEqual(JSON.parse(message.split('\n')[1]), { ...task, taskId })
    assert.deepEqual(calls.at(-1), { sessionKey, message, idempotencyKey, disableTools: true,
      deliver: false, promptMode: 'minimal', lightContext: true })
    assert.deepEqual(result, { taskId, sessionKey, runId: String(calls.length), status: 'pending' })
  }
  for (const key of ['sessionKey', 'idempotencyKey']) assert.notEqual(calls[0][key], calls[1][key])
})

test('coordinator pin and snapshot must agree before dispatch', async () => {
  let calls = 0
  const host = { run() { calls++ } }
  assert.throws(() => reviewerLauncher(host, 'main:other', pin))
  const launch = reviewerLauncher(host, 'reviewer', pin)
  for (const change of [{ snapshot: 'changed' }, { pin: '0'.repeat(64) }, { taskId: '' }]) {
    await assert.rejects(launch({ ...task, ...change }), /Invalid reviewer task/)
  }
  assert.equal(calls, 0)
})

test('no fallback, redirect, raw diagnostics or missing acknowledgment', async () => {
  for (const run of [() => ({ runId: '1', sessionKey: 'other' }), () => ({ runId: '1' }),
    ({ sessionKey }) => ({ sessionKey }), () => { throw Error('private') }]) {
    await assert.rejects(reviewerLauncher({ run }, 'reviewer', pin)(task),
      { message: 'Reviewer launch unconfirmed' })
  }
})
