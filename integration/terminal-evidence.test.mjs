import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { collectTerminalEvidence, checkImportedBinding } from './terminal-evidence.mjs'

const handle = { runId:'current', sessionKey:'reviewer-session' }
const text = 'Literal reply \r\n'
const textSha256 = createHash('sha256').update(text).digest('hex')
const reply = { ...handle, completionId:'completion', status:'ok', stopReason:'stop',
  terminalReply:{ disposition:'visible', text } }
const event = { ...handle, completionId:'completion', textSha256 }
const collect = (r = reply, e = event) => collectTerminalEvidence(handle, {
  wait: binding => { assert.deepEqual(binding, handle); return r },
  observe: binding => { assert.deepEqual(binding, handle); return e }
})

test('returns only exact reply bytes tied to the independently observed completion', async () => {
  assert.deepEqual(await collect(), { completionId:'completion', text, textSha256 })
})

test('rejects stale, incomplete, nonterminal and byte-mismatched observations', async () => {
  for (const e of [null, { ...event, runId:'prior' }, { ...event, sessionKey:'peer' },
    { ...event, completionId:'old' }, { ...event, textSha256:undefined }]) await assert.rejects(collect(reply, e))
  for (const r of [{ ...reply, status:'pending' }, { ...reply, stopReason:'length' },
    { ...reply, completionId:undefined }, { ...reply, yielded:true },
    { ...reply, terminalReply:{ ...reply.terminalReply, text:text.trimEnd() } }]) await assert.rejects(collect(r))
})

test('invalid run or session IDs never reach either terminal source', async () => {
  for (const field of ['runId', 'sessionKey']) {
    for (const value of [undefined, null, 1, '', ' ', ' padded', 'trailing ', '\ud800']) {
      const calls = []
      await assert.rejects(collectTerminalEvidence({ ...handle, [field]:value }, {
        wait() { calls.push('wait'); return reply },
        observe() { calls.push('observe'); return event }
      }))
      assert.deepEqual(calls, [])
    }
  }
})

function fixture() {
  const launch = { ...handle, taskId:'task', reviewerId:'metrology',
    briefSha256:'b'.repeat(64), promptSha256:'a'.repeat(64) }
  const prior = { runId:'previous', sessionKey:'previous-session', completionId:'previous-end' }
  const receipts = { admission:{ ...launch, sequence:1 }, wait:{ ...handle, sequence:2 },
    reply:{ ...structuredClone(reply), sequence:3 }, event:{ ...event, sequence:4 } }
  return { launch, prior, receipts }
}

test('import requires explicit pre-wait assignment and exact independent terminal observations', () => {
  const { launch, prior, receipts } = fixture()
  const check = () => checkImportedBinding(launch, prior, receipts)
  assert.equal(check(), 'consistent')
  for (const row of [launch, prior, ...Object.values(receipts), receipts.reply.terminalReply]) {
    for (const key of Object.keys(row)) {
      const value = row[key]
      delete row[key]
      assert.equal(check(), 'missing', key)
      row[key] = value
    }
  }
  assert.equal(check(), 'consistent')
  receipts.admission = Object.create(receipts.admission)
  assert.equal(check(), 'missing')
})

test('import distinguishes reused identity, foreign records, swapped seats and byte drift', () => {
  for (const [field, patch, expected] of [
    ['admission', { sequence:2 }, 'out-of-order'],
    ['wait', { sequence:0 }, 'out-of-order'],
    ['event', { sequence:3 }, 'out-of-order'],
    ['admission', { reviewerId:'statistics' }, 'assignment-mismatch'],
    ['admission', { taskId:'other' }, 'assignment-mismatch'],
    ['admission', { briefSha256:'c'.repeat(64) }, 'brief-mismatch'],
    ['admission', { promptSha256:'c'.repeat(64) }, 'digest-mismatch'],
    ['event', { completionId:'other' }, 'completion-mismatch'],
    ['event', { textSha256:'c'.repeat(64) }, 'digest-mismatch'],
    ['reply', { terminalReply:{ disposition:'visible', text:text.trimEnd() } }, 'digest-mismatch'],
    ['reply', { status:'pending' }, 'nonterminal'],
    ['reply', { aborted:true }, 'nonterminal'],
    ['reply', { yielded:true }, 'nonterminal'],
    ...['admission', 'wait', 'reply', 'event'].flatMap(name => [
      [name, { runId:'previous' }, 'stale'], [name, { runId:'other' }, 'foreign'],
      [name, { sessionKey:'other' }, 'session-mismatch']
    ])
  ]) {
    const { launch, prior, receipts } = fixture()
    Object.assign(receipts[field], patch)
    assert.equal(checkImportedBinding(launch, prior, receipts), expected, field)
  }
  const { launch, prior, receipts } = fixture()
  receipts.reply.completionId = receipts.event.completionId = prior.completionId
  assert.equal(checkImportedBinding(launch, prior, receipts), 'stale')
})
