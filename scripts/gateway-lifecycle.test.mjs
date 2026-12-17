import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { captureLifecycle } from './gateway-lifecycle.mjs'

const handle = { runId: 'synthetic-run', sessionKey: 'synthetic-key' }
const hash = text => createHash('sha256').update(Buffer.from(text)).digest('hex')
const text = 'synthetic λ🦉  \r\n'
function terminal() {
  return {
    ...handle, stream: 'lifecycle', sessionId: 'synthetic-session',
    data: {
      phase: 'end', stopReason: 'stop', terminalReply: { disposition: 'visible', text },
      terminalReceipt: { runId: handle.runId, sessionId: 'synthetic-session',
        turnId: 'synthetic-turn', terminalDisposition: 'visible', rerouted: false }
    }
  }
}

test('capture before acknowledgement; preserve bytes but not identifiers or prose', () => {
  const sink = captureLifecycle()
  const event = terminal()
  sink.observe(event)
  event.data.terminalReply.text = 'changed'
  const result = sink.finish(handle)
  assert.equal(result.status, 'blocked')
  assert.match(result.reason, /completion/)
  assert.deepEqual(result.evidence, {
    runSha256: hash(handle.runId), sessionKeySha256: hash(handle.sessionKey),
    textSha256: hash(text), sessionIdSha256: hash('synthetic-session'),
    turnSha256: hash('synthetic-turn')
  })
  assert.doesNotMatch(JSON.stringify(result), /synthetic/)
  assert.throws(() => sink.finish(handle), /closed/)
  assert.throws(() => sink.observe(event), /closed/)
})

test('no receipt: preserve only observed fields; no completion inferred', () => {
  const sink = captureLifecycle()
  const event = terminal()
  delete event.data.terminalReceipt
  sink.observe(event)
  const result = sink.finish(handle)
  assert.equal(result.status, 'blocked')
  assert.deepEqual(Object.keys(result.evidence), ['runSha256', 'sessionKeySha256', 'textSha256'])
})

test('reject absent, repeated, foreign, failed and contradictory terminals', () => {
  const bad = []
  for (const edit of [
    e => { delete e.sessionKey }, e => { e.runId = 'prior' }, e => { e.sessionKey = 'other' },
    e => { e.stream = 'assistant' }, e => { e.data.phase = 'error' },
    e => { e.data.status = 'timeout' }, e => { e.data.error = 'private' },
    e => { e.data.yielded = true }, e => { delete e.data.stopReason },
    e => { e.data.terminalReply.disposition = 'silent' },
    e => { e.data.terminalReply.text = '\ud800' },
    e => { e.data.terminalReceipt.runId = 'foreign' },
    e => { e.data.terminalReceipt.sessionId = 'other' },
    e => { e.data.terminalReceipt.rerouted = true }
  ]) {
    const event = terminal()
    edit(event)
    bad.push([event])
  }
  for (const events of [[], [null], [terminal(), terminal()], [null, terminal()], ...bad]) {
    const sink = captureLifecycle()
    events.forEach(sink.observe)
    assert.deepEqual(sink.finish(handle), { status: 'blocked', reason: 'No unique matching visible terminal' })
  }
})

function capture(event) {
  const sink = captureLifecycle()
  sink.observe(event)
  return sink.finish(handle)
}

const flags = ['aborted', 'yielded', 'pendingError', 'sourceReplyDelivered']
for (const field of [...flags, 'timeoutPhase', 'sessionId', 'receipt.sourceReplyDelivered']) {
  test('no fingerprint for invalid ' + field, () => {
    const invalid = [undefined, null, 0, '', true]
    if (field === 'timeoutPhase') invalid.push(false, 'execution')
    if (field === 'sessionId') invalid.push(false, ' padded ', '\ud800')
    for (const value of invalid) {
      const event = terminal()
      if (field === 'receipt.sourceReplyDelivered') {
        event.data.terminalReceipt.sourceReplyDelivered = value
      } else {
        delete event.data.terminalReceipt
        if (field === 'sessionId') event.sessionId = value
        else event.data[field] = value
      }
      const result = capture(event)
      assert.equal(result.status, 'blocked')
      assert.equal(Object.hasOwn(result, 'evidence'), false, field + ': ' + String(value))
    }
  })
}

test('explicit false flags and omitted sessionId preserve valid fingerprints', () => {
  const event = terminal()
  delete event.sessionId
  for (const field of flags) event.data[field] = false
  event.data.terminalReceipt.sourceReplyDelivered = false
  assert.equal(capture(event).evidence.textSha256, hash(text))
  delete event.data.terminalReceipt
  assert.equal(capture(event).evidence.textSha256, hash(text))
})
