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

test('complete imports bind to fixed launch pins, not to a common attempt across seats', () => {
  function seat(attempt, reviewerId) {
    const { launch, prior, receipts } = fixture()
    const runId = attempt + '-' + reviewerId
    const binding = { runId, sessionKey:'session-' + runId }
    Object.assign(launch, binding, { reviewerId })
    Object.assign(receipts.admission, launch)
    Object.assign(receipts.wait, binding)
    const end = { ...binding, completionId:'end-' + runId }
    Object.assign(receipts.reply, end)
    Object.assign(receipts.event, end)
    return { launch, prior, receipts }
  }

  // Same task and reply bytes throughout. Substitute whole, internally valid records.
  const metrology = ['A', 'B'].map(id => seat(id, 'metrology'))
  const safety = ['A', 'B'].map(id => seat(id, 'safety'))
  const records = [...metrology, ...safety]
  for (const pin of records) {
    for (const source of records) {
      assert.equal(checkImportedBinding(pin.launch, pin.prior, source.receipts),
        pin === source ? 'consistent' : 'foreign',
        pin.launch.runId + ' receiving ' + source.launch.runId)
    }
  }

  // Moving pins with receipts hides both mixed attempts from a per-launch check.
  for (const left of metrology) {
    for (const right of safety) {
      const results = [left, right].map(({ launch, prior, receipts }) =>
        checkImportedBinding(launch, prior, receipts))
      assert.deepEqual(results, ['consistent', 'consistent'],
        left.launch.runId + ' with ' + right.launch.runId)
    }
  }
})

test('aborted or malformed abort flags stop collection before terminal observation', async () => {
  let observations = 0
  for (const aborted of [true, 0, null, undefined, 'false']) {
    await assert.rejects(collectTerminalEvidence(handle, {
      wait: () => ({ ...reply, aborted }),
      observe: () => { observations++; return event }
    }), /No visible terminal reply/)
  }
  assert.equal(observations, 0)
  assert.deepEqual(await collect({ ...reply, aborted:false }), await collect())
})

test('negative terminal flags must be absent or false before observation', async () => {
  let observations = 0
  for (const key of ['yielded', 'pendingError', 'missingScope', 'retryableTransportError']) {
    for (const value of [0, '', null, undefined, true, 'false']) {
      await assert.rejects(collectTerminalEvidence(handle, {
        wait: () => ({ ...reply, [key]:value }),
        observe: () => { observations++; return event }
      }), /No visible terminal reply/)
    }
    assert.deepEqual(await collect({ ...reply, [key]:false }), await collect())
  }
  assert.equal(observations, 0)
})

test('hidden terminal flags cannot disappear during cloning', async () => {
  let observations = 0
  for (const key of ['yielded', 'pendingError', 'missingScope', 'retryableTransportError', 'aborted']) {
    for (const descriptor of [{ value: true }, { value: 0 }, { get() { return false } }]) {
      await assert.rejects(collectTerminalEvidence(handle, {
        wait: () => Object.defineProperty({ ...reply }, key, descriptor),
        observe: () => { observations++; return event }
      }), /No visible terminal reply/)
    }
    assert.deepEqual(await collect(Object.defineProperty({ ...reply }, key, { value: false })), await collect())
  }
  assert.equal(observations, 0)
})

test('native Gateway binding uses independent session and receipt identities', async () => {
  const { adaptGatewayTerminal, collectTerminalEvidence } = await import('./terminal-evidence.mjs')
  const launch = { runId:'fresh', sessionKey:'reviewer-session' }
  const terminalReceipt = { runId:'fresh', sessionId:'generation', turnId:'turn',
    terminalDisposition:'visible', rerouted:false, successfulToolNames:[] }
  const terminalReply = { disposition:'visible', text:' exact bytes\n' }
  const wait = { status:'ok', stopReason:'stop', runId:'fresh', terminalReceipt, terminalReply }
  const event = { ...launch, stream:'lifecycle', data:{ phase:'end', executionSettled:true,
    stopReason:'stop', terminalReply, terminalReceipt } }
  const collect = async (w, e) => {
    const native = adaptGatewayTerminal(launch, w, e)
    return collectTerminalEvidence(launch, { wait:() => native.reply, observe:() => native.event })
  }
  assert.equal((await collect(wait, event)).text, terminalReply.text)
  await assert.rejects(collect(wait, { ...event, sessionKey:'peer' }))
  assert.equal((await collect({ ...wait, sessionKey:launch.sessionKey }, event)).text, terminalReply.text)
  await assert.rejects(collect({ ...wait, sessionKey:'peer' }, event))
  await assert.rejects(collect(wait, { ...event, data:{ ...event.data,
    terminalReceipt:{ ...terminalReceipt, turnId:'prior' } } }))
  await assert.rejects(collect({ ...wait, terminalReply:{ ...terminalReply, text:'changed' } }, event))
})

test('native wait and lifecycle flags are checked before copying the reply', async () => {
  const { adaptGatewayTerminal } = await import('./terminal-evidence.mjs')
  const binding = {runId:'run', sessionKey:'reviewer'}
  const terminalReceipt = {runId:'run',sessionId:'generation',turnId:'turn',
    terminalDisposition:'visible',rerouted:false,successfulToolNames:[]}
  const terminalReply = {disposition:'visible',text:'answer'}
  const wait = {runId:'run',terminalReceipt,terminalReply,stopReason:'stop',status:'ok'}
  const data = {phase:'end',executionSettled:true,terminalReceipt,terminalReply,stopReason:'stop'}
  const event = {...binding,stream:'lifecycle',data}
  assert.doesNotThrow(() => adaptGatewayTerminal(binding,wait,event))
  for (const descriptor of [{value:true},{value:'false'},{get(){throw Error('unexpected getter')}}]) {
    const hidden = record => Object.defineProperty({...record},'aborted',descriptor)
    assert.throws(() => adaptGatewayTerminal(binding,hidden(wait),event), /terminal binding/)
    assert.throws(() => adaptGatewayTerminal(binding,wait,{...event,data:hidden(data)}), /terminal binding/)
  }
})
