import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { qualify } from './gateway-dispatch.mjs'

const revision = 'a'.repeat(40)
const hash = text => createHash('sha256').update(text).digest('hex')

function fixture(change = () => {}) {
  const requests = []
  const waits = []
  const admissions = new Map()
  const records = new Map()
  return {
    gatewayBuild: 'private-build', agentId: 'synthetic', requests, waits,
    host: {
      run(request) {
        requests.push(request)
        const n = requests.length
        const launch = { runId: 'private-run-' + n, sessionKey: request.sessionKey }
        const ids = { ...launch, completionId: 'private-completion-' + n }
        const text = '[[1,10],[3,20]]\n' + request.message.split('\n').at(-1)
        const reply = { ...ids, status: 'ok', terminalReply: { disposition: 'visible', text } }
        const event = { ...ids, textSha256: hash(text) }
        const { taskId, reviewerId } = JSON.parse(request.message.split('\n')[1])
        const dispatch = { ...launch, taskId, reviewerId, promptSha256: hash(request.message) }
        admissions.set(launch.runId, dispatch)
        const pair = { reply, event }
        if (n === 2) change(pair, records.get('private-run-1'))
        records.set(launch.runId, pair)
        return launch
      },
      waitForRun({ runId }) {
        waits.push(runId)
        return records.get(runId).reply
      }
    },
    dispatchEvent: runId => admissions.get(runId),
    terminalEvent: runId => records.get(runId).event
  }
}

test('synthetic: reject prior at ingress then collect fresh on original second handle', async () => {
  const adapter = fixture()
  const receipt = await qualify(adapter, revision)
  assert.equal(receipt.status, 'matched')
  assert.equal(receipt.stale, 'rejected')
  assert.equal(receipt.provenance, 'operator verification required')
  assert.equal(receipt.revision, revision)
  assert.deepEqual(adapter.waits, ['private-run-1', 'private-run-2'])
  assert.equal(adapter.requests.length, 2)
  for (const [i, job] of receipt.jobs.entries()) {
    const request = adapter.requests[i]
    assert.ok(request.disableTools && !request.deliver)
    assert.equal(job.reviewerId, ['metrology', 'statistics'][i])
    assert.equal(job.promptSha256, hash(request.message))
    assert.equal(job.launchRun, hash(adapter.waits[i]))
    assert.equal(job.launchSession, hash(request.sessionKey))
    assert.equal(job.terminalRun, job.launchRun)
    assert.equal(job.terminalSession, job.launchSession)
    assert.equal(job.completion, hash('private-completion-' + (i + 1)))
    assert.equal(job.count, 2)
  }
  assert.doesNotMatch(JSON.stringify(receipt), /private-|agent:|END-|\[1,10\]/)
})

test('synthetic: stale delivery, missing identity, contradictory or reused evidence block', async () => {
  for (const change of [
    (pair, old) => Object.assign(pair, old),
    (pair, old) => { pair.event = old.event },
    ({ reply, event }, old) => { reply.completionId = event.completionId = old.event.completionId },
    ({ event }) => { event.textSha256 = hash('different') },
    ...['reply', 'event'].flatMap(side => ['sessionKey', 'runId', 'completionId'].flatMap(key => [
      pair => { delete pair[side][key] },
      pair => { pair[side][key] = 'wrong' }
    ]))
  ]) {
    assert.deepEqual(await qualify(fixture(change), revision),
      { status: 'blocked', stage: 'terminal correlation' })
  }
})

test('synthetic: even correlated IDs cannot rescue prior text or wrong citations', async () => {
  for (const stale of [true, false]) {
    const adapter = fixture(({ reply, event }, old) => {
      reply.terminalReply.text = stale ? old.reply.terminalReply.text
        : reply.terminalReply.text.replace('3,20', '3,21')
      event.textSha256 = hash(reply.terminalReply.text)
    })
    assert.deepEqual(await qualify(adapter, revision), { status: 'blocked', stage: 'candidate validation' })
  }
})

test('missing prerequisites prevent dispatch; private diagnostics stay private', async () => {
  const adapter = fixture()
  assert.equal((await qualify(adapter, 'main')).status, 'blocked')
  assert.equal((await qualify({ ...adapter, terminalEvent: null }, revision)).status, 'blocked')
  assert.equal((await qualify({ ...adapter, dispatchEvent: null }, revision)).status, 'blocked')
  assert.equal(adapter.requests.length, 0)
  adapter.terminalEvent = () => { throw Error('private-diagnostic') }
  assert.deepEqual(await qualify(adapter, revision), { status: 'blocked', stage: 'terminal correlation' })
  assert.equal(adapter.requests.length, 1)
})

test('assignment drift blocks before the affected wait, even with valid replies', async () => {
  for (const index of [0, 1]) {
    for (const key of ['reviewerId', 'taskId', 'sessionKey', 'runId', 'promptSha256']) {
      for (const missing of [true, false]) {
        const adapter = fixture()
        const lookup = adapter.dispatchEvent
        adapter.dispatchEvent = runId => {
          const row = lookup(runId)
          if (adapter.requests.length !== index + 1) return row
          if (missing) delete row[key]
          else if (index) row[key] = lookup('private-run-1')[key]
          else row[key] = key === 'reviewerId' ? 'statistics' : 'foreign'
          return row
        }
        assert.deepEqual(await qualify(adapter, revision),
          { status: 'blocked', stage: 'dispatch correlation' })
        assert.equal(adapter.requests.length, index + 1)
        assert.equal(adapter.waits.length, index)
      }
    }
  }
})
