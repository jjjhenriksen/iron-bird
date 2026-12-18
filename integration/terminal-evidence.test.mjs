import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { collectTerminalEvidence } from './terminal-evidence.mjs'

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
