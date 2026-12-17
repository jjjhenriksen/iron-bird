import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { launchBoundObservations } from './bound-observations.mjs'

const snapshot = '[[1,7],[2,7],[1,7],[1,8]]'
const hash = value => createHash('sha256').update(value).digest('hex')
const pin = hash(snapshot)
const task = { taskId:'t', reviewerId:'stats', revision:1, snapshot, pin, x:1 }
function fixture(matched) {
  let message
  return {
    get message() { return message },
    run(input) {
      message = input.message
      return { sessionKey:input.sessionKey, runId:'r' }
    },
    waitForRun() {
      const body = JSON.stringify({ count:matched.length, matched, minY:7, maxY:8 })
      const text = body + '\n' + message.split('\n').at(-1)
      return { status:'ok', terminalReply:{ disposition:'visible', text } }
    }
  }
}

test('collect repeated measurements against launch inputs, not subsequent edits', async () => {
  const matched = [[1,7],[3,7],[4,8]]
  const host = fixture(matched)
  const input = { ...task }
  const pending = await launchBoundObservations(host, 'agent', pin, input)
  Object.assign(input, { snapshot:'[[2,9]]', pin:hash('[[2,9]]'), x:2 })
  assert.match(host.message, /exactly equal to 1,/)
  assert.equal(pending.handle.runId, 'r')
  assert.deepEqual(await pending.collect(), { taskId:'t', pin, x:1, count:3, matched, minY:7, maxY:8 })
})

test('valid ending, count and extrema cannot mask missing or shifted rows', async () => {
  for (const rows of [[[1,7],[4,8]], [[2,7],[3,7],[4,8]]]) {
    const pending = await launchBoundObservations(fixture(rows), 'agent', pin, task)
    await assert.rejects(pending.collect(), /source citations/)
  }
})

test('no launch on source drift, invalid query or empty selection', async () => {
  for (const patch of [{ pin:hash('other') }, { snapshot:snapshot+' ' }, { x:NaN }, { x:3 }]) {
    const host = fixture([])
    await assert.rejects(launchBoundObservations(host, 'agent', pin, { ...task, ...patch }))
    assert.equal(host.message, undefined)
  }
})

test('number all rows before dispatch and distinguish the view from the source', async () => {
  const host = fixture([[1,7],[3,7],[4,8]])
  const pending = await launchBoundObservations(host, 'agent', pin, task)
  const packet = JSON.parse(host.message.split('\n')[1])
  assert.equal(packet.snapshot, '[[1,1,7],[2,2,7],[3,1,7],[4,1,8]]')
  assert.match(packet.scope, /\[row,x,y\]/)
  assert.equal(packet.pin, hash(packet.snapshot))
  assert.equal(pending.viewPin, packet.pin)
  assert.notEqual(packet.pin, pin)
  assert.equal((await pending.collect()).pin, pin)
})

function rawHost(text, validEnding = true) {
  const host = fixture([])
  host.waitForRun = () => ({
    status:'ok', terminalReply:{ disposition:'visible',
      text:text + '\n' + (validEnding ? host.message.split('\n').at(-1) : 'wrong') }
  })
  return host
}

test('derive summaries only from exact raw citations, preserving repeats and signs', async () => {
  const snapshot = '[[1,-4],[2,99],[1,-4],[1,-2]]'
  const pin = hash(snapshot)
  const matched = [[1,-4],[3,-4],[4,-2]]
  const host = rawHost(JSON.stringify(matched))
  const pending = await launchBoundObservations(host, 'agent', pin,
    { ...task, snapshot, pin }, 'citations')
  assert.match(host.message, /exactly one JSON array/)
  assert.deepEqual(await pending.collect(), { taskId:'t', pin, x:1, matched,
    count:3, minY:-4, maxY:-2, summarySource:'coordinator' })
})

test('reject invalid arrays and never salvage contradictory reports', async () => {
  const valid = '[[1,7],[3,7],[4,8]]'
  const conflict = '{"count":17,"matched":' + valid + ',"minY":7,"maxY":8}'
  for (const text of [conflict, '[]', '[[1,7],[4,8]]', '[[2,7],[3,7],[4,8]]',
    '[[1,7],[3,7],[4,8.0000000000000001]]', valid + valid, valid]) {
    const pending = await launchBoundObservations(rawHost(text, text !== valid),
      'agent', pin, task, 'citations')
    await assert.rejects(pending.collect())
  }
  const legacy = await launchBoundObservations(rawHost(conflict), 'agent', pin,
    { ...task, format:'citations' })
  await assert.rejects(legacy.collect(), /Invalid observation candidate/)
  const host = rawHost(valid)
  await assert.rejects(launchBoundObservations(host, 'agent', pin, task, 'prose'), /format/)
  assert.equal(host.message, undefined)
})
