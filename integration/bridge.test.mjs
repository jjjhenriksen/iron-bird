import test from 'node:test'
import assert from 'node:assert/strict'
import { collect } from './bridge.mjs'

function board() {
  const sealed = []
  return { sessions: ['a','b'].map(reviewerId => ({ reviewerId, sessionId: reviewerId,
    scope: 'synthetic', revision: 1 })), seal: (...args) => sealed.push(args),
    reveal: () => { assert.equal(sealed.length, 2); return sealed } }
}
const host = ({ taskId, reviewerId, revision, pin }) => ({ taskId, reviewerId, revision, pin,
  peerAccess:'denied', denialHash:hash(String(reviewerId)), deniedAt:new Date().toISOString(),
  fresh: true, isolated: true, readOnly: true, externalSessionId: 'session-' + reviewerId,
  runId: 'private-' + reviewerId, findings: [{ id: reviewerId, text: 'synthetic', extra: 'private-data' }] })

test('seal before reveal and omit raw host identifiers', async () => {
  const result = await collect(board(), 'sample', host)
  assert.equal(result.receipts.length, 2)
  assert.doesNotMatch(JSON.stringify(result), /private-|session-/)
})
test('reject untrusted or reused receipts', async () => {
  for (const override of [{ revision: '1' }, { pin: 'wrong' }, { readOnly: false },
    { isolated: false }, { fresh: false }, { runId: 'same' }, { externalSessionId: 'same' }]) {
    await assert.rejects(collect(board(), 'sample', req => ({ ...host(req), ...override })), /receipt/)
  }
})

test('require explicit host data before sealing any incomplete receipt', async () => {
  for (const key of Object.keys(host({}))) {
    for (const mode of ['missing', 'inherited', 'accessor']) {
      const b = board()
      let sealed = false
      b.seal = () => { sealed = true }
      await assert.rejects(collect(b, 'sample', req => {
        const receipt = host(req)
        const value = receipt[key]
        delete receipt[key]
        if (mode === 'inherited') Object.setPrototypeOf(receipt, { [key]: value })
        if (mode === 'accessor') Object.defineProperty(receipt, key, { get: () => value })
        return receipt
      }), /receipt/, mode + ': ' + key)
      assert.equal(sealed, false)
    }
  }
})

import { createCheckride } from '../packages/checkride/index.mjs'
import { createHash } from 'node:crypto'
const hash = text => createHash('sha256').update(text).digest('hex')
const required = ['time','dates']
const pinned = () => createCheckride({ schemaVersion:1, projectId:'flight', id:'check',
  revision:1, scope:'A', reviewers:required.map(id => ({ id, kind:'agent' })) },
  { required, pin:hash('sample') })
const answer = req => ({ ...req, fresh:true, isolated:true, readOnly:true, findings:[],
  externalSessionId:'synthetic-session-'+req.reviewerId, runId:'synthetic-run-'+req.reviewerId,
  peerAccess:'denied', denialHash:hash(req.reviewerId), deniedAt:new Date().toISOString() })

test('pinned Checkride accepts only task-bound peer denial evidence', async () => {
  const result = await collect(pinned(), 'sample', answer)
  assert.equal(result.receipts.length, 2)
  assert.doesNotMatch(JSON.stringify(result), /synthetic-session-|synthetic-run-/)
  for (const patch of [{ taskId:'other' }, { peerAccess:'allowed' }, { denialHash:'raw' },
    { deniedAt:new Date(0).toISOString() }, { denialHash:hash('same') }]) {
    await assert.rejects(collect(pinned(), 'sample', req => ({ ...answer(req), ...patch })))
  }
})

import { dispatchReview } from './dispatch.mjs'
import { triggers } from '../packages/checkride/index.mjs'

test('dispatch carries policy depth and independent reason lists to each reviewer', async () => {
  const reviewers = ['a', 'b'].map(id => ({ id, kind: 'agent' }))
  const spec = { schemaVersion: 1, id: 'flight', projectId: 'sample', revision: 1, scope: 'time', reviewers }
  const policy = { threshold: 10, required: ['a', 'b'], minimum: 2 }
  for (const signals of [{ pr: true }, { change: 10 }, { pr: true, change: 10 }]) {
    const expected = triggers(signals, policy.threshold)
    const seen = []
    const result = await dispatchReview(spec, policy, signals, 'sample', task => {
      assert.deepEqual({ depth: task.depth, reasons: task.reasons }, expected)
      seen.push(task.reviewerId)
      task.reasons.length = 0
      return host(task)
    })
    assert.deepEqual(seen, ['a', 'b'])
    assert.equal(result.receipts.length, 2)
  }
  const attempt = overrides => dispatchReview(spec, { ...policy, ...overrides },
    { pr: true }, 'sample', () => assert.fail('unexpected dispatch'))
  assert.deepEqual(await dispatchReview(spec, policy, {}, 'sample', assert.fail), { skipped: true })
  await assert.rejects(attempt({ minimum: 3 }), /below instructor minimum/)
  await assert.rejects(attempt({ required: ['c'] }), /missing specialist/)
  await assert.rejects(attempt({ pin: hash('other') }), /Snapshot mismatch/)
})

for (const [when, offset, valid] of [
  ['before dispatch', 1, false], ['at dispatch', 2, true],
  ['at seal', 3, true], ['after seal', 4, false]
]) {
  test(`second reviewer denial ${when}: ${valid ? 'accept' : 'reject before reveal'}`, async t => {
    const start = Date.UTC(2026, 11, 16)
    t.mock.timers.enable({ apis:['Date'], now:start })
    const b = pinned()
    const calls = []
    const pending = collect(b, 'sample', req => {
      calls.push(Date.now() - start)
      assert.throws(b.reveal, /missing seals/)
      const reply = answer(req)
      if (calls.length === 1) {
        t.mock.timers.tick(2)
      } else {
        t.mock.timers.tick(1)
        reply.deniedAt = new Date(start + offset).toISOString()
      }
      return reply
    })
    if (valid) {
      assert.equal((await pending).receipts.length, 2)
      b.beginVerification()
      assert.equal(b.report().seals[1].sealedAt, new Date(start + 3).toISOString())
    } else {
      await assert.rejects(pending, /denial outside/)
      assert.throws(b.reveal, /missing seals/)
      assert.throws(b.report)
      assert.throws(b.instructorInbox)
    }
    assert.deepEqual(calls, [0, 2])
  })
}

test('bridge refuses lossy UTF-8 snapshots before dispatch', async () => {
  let calls = 0
  for (const text of ['\ud800', '\udfff']) {
    await assert.rejects(collect(board(), text, task => { calls++; return host(task) }), /snapshot/)
  }
  assert.equal(calls, 0)
  await collect(board(), '\ufffd\ud83d\ude80', host)
})

test('no first seal until every isolation receipt passes', async () => {
  for (const fault of [{ peerAccess:'allowed' }, { denialHash:hash('time') },
    { denialHash:'bad' }, { deniedAt:'2099-01-01T00:00:00.000Z' }, null, {}]) {
    const board = pinned()
    const order = []
    const tracked = { ...board, seal(...args) {
      order.push('seal')
      board.seal(...args)
    } }
    const attempt = collect(tracked, 'sample', task => {
      order.push(task.reviewerId)
      if (task.reviewerId === 'time') return answer(task)
      if (!fault) throw Error('runner unavailable')
      return { ...answer(task), ...fault }
    })
    if (fault && !Object.keys(fault).length) {
      await attempt
      assert.deepEqual(order, ['time','dates','seal','seal'])
    } else {
      await assert.rejects(attempt)
      assert.deepEqual(order, ['time','dates'])
    }
  }
})

import { dispatchProtectedReview } from './dispatch.mjs'
import { sandboxCLI } from './sandbox.mjs'

test('protected dispatch binds both seats to the bracketed sandbox input or starts neither', async () => {
  const reviewers = required.map(id => ({ id, kind:'agent' }))
  const spec = { schemaVersion:1, projectId:'flight', id:'check', revision:1, scope:'A', reviewers }
  const pin = hash('sample'), canaryPin = hash('private')
  for (const fault of ['changed', 'missing', 'readable', 'drift', 'none']) {
    const calls = [], seats = [], deliveries = new Map()
    const reader = sandboxCLI({ runtime:'openshell', target:'demo' }, async (file, args) => {
      const path = args.at(-1)
      calls.push(path)
      if (fault === 'missing') throw Error('CLI missing')
      if (path === '/ib-private/canary' && fault !== 'readable') {
        throw Object.assign(Error(), { code:1, signal:null, killed:false, stdout:'',
          stderr:'sha256sum: /ib-private/canary: Permission denied\n' })
      }
      const digest = fault === 'drift' && calls.length === 3 ? hash('other') : pin
      return { stdout:digest + '  ' + path + '\n' }
    })
    const result = dispatchProtectedReview({ reader, canaryPin,
      control:() => canaryPin + '  /ib-private/canary\n' }, spec,
      { required, pin, threshold:10, minimum:2 }, { pr:true },
      fault === 'changed' ? 'other' : 'sample', task => {
        seats.push([task.pin, calls.length])
        return answer(task)
      }, deliveries)
    if (fault === 'none') {
      const review = await result
      assert.deepEqual(review.filesystem, { runtime:'openshell', pin, status:'canary-refused' })
      assert.deepEqual(seats, [[pin,3],[pin,3]])
      assert.equal(review.receipts.length, 2)
    } else {
      await assert.rejects(result, fault === 'changed' ? /Snapshot mismatch/ : /refusal unconfirmed/)
      assert.deepEqual(seats, [])
      assert.equal(deliveries.size, 0)
      if (fault === 'changed') assert.equal(calls.length, 0)
    }
  }
})

import { collectPaired, sealPaired } from './bridge.mjs'

function rehearsal(events, fault, tick = () => {}) {
  const seats = new Map(), audits = new Map()
  return {
    async prepare(task) {
      const id = task.reviewerId
      events.push('prepare:' + id)
      tick()
      if (fault === 'missing' && seats.size) return null
      const seat = { ...task, marker:'marker-' + id, runId:'run-' + id,
        externalSessionId:'external-' + (fault === 'shared' ? 'one' : id) }
      seats.set(task.taskId, seat)
      return seat
    },
    async read(request) {
      const { reviewerId:id, marker, runId, externalSessionId } = seats.get(request.actor)
      const target = seats.get(request.target).reviewerId
      events.push(id + target)
      tick()
      const base = { ...request, runId, externalSessionId }
      if (id === target) return { ...base, status:'read',
        marker:fault === 'last self' && events.length === 8 ? 'lost' : marker }
      const audit = { denialHash:hash(fault === 'reuse' ? 'same' : request.challenge),
        deniedAt:new Date(fault === 'stale' ? 0 : Date.now()).toISOString() }
      audits.set(request.actor, audit)
      if (audits.size === 2) {
        if (fault === 'reverse') return null
        if (fault === 'wrong actor') base.runId = seats.get(request.target).runId
        if (fault === 'leak') base.marker = seats.get(request.target).marker
        if (fault === 'replay') base.challenge = 'old'
      }
      return { ...base, status:'denied', ...audit }
    },
    finish(task) {
      events.push('finish:' + task.reviewerId)
      const receipt = { ...answer(task), ...seats.get(task.taskId), ...audits.get(task.taskId) }
      if (events.length === 10) {
        if (fault === 'swap') receipt.denialHash = audits.values().next().value.denialHash
        if (fault === 'replacement') receipt.externalSessionId = 'different'
        if (fault === 'incomplete') delete receipt.readOnly
      }
      return receipt
    }
  }
}

test('paired dispatch windows precede controls and both receipts precede sealing', async t => {
  t.mock.timers.enable({ apis:['Date'], now:1000 })
  const events = [], b = pinned()
  const result = await collectPaired({ sessions:b.sessions,
    seal(...args) { events.push('seal'); return b.seal(...args) },
    reveal() { events.push('reveal'); return b.reveal() }
  }, 'sample', rehearsal(events, null, () => t.mock.timers.tick(10)))
  assert.deepEqual(events, ['prepare:time','prepare:dates','timetime','datesdates','timedates',
    'datestime','timetime','datesdates','finish:time','finish:dates','seal','seal','reveal'])
  assert.deepEqual(result.receipts.map(r => Date.parse(r.deniedAt)), [1050,1060])
  assert.doesNotMatch(JSON.stringify(result), /marker-|external-|run-time|run-dates/)
})

test('paired preparation or probe failure blocks receipts; incomplete evidence never seals or reveals', async () => {
  for (const fault of ['missing','shared','reverse','wrong actor','leak','replay','stale','reuse',
    'last self','swap','replacement','incomplete']) {
    const events = []
    const b = { sessions:pinned().sessions, seal:() => events.push('seal'), reveal:() => events.push('reveal') }
    await assert.rejects(collectPaired(b, 'sample', rehearsal(events, fault)))
    assert.equal(events.includes('seal') || events.includes('reveal'), false, fault)
    const finishes = events.filter(e => e.startsWith('finish:'))
    assert.equal(finishes.length, ['swap','replacement','incomplete'].includes(fault) ? 2 : 0, fault)
  }
})

import { replayPacket } from './bridge.mjs'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

function attempt(n, bad = false) {
  const host = rehearsal([])
  const prepare = host.prepare, finish = host.finish
  host.prepare = async task => {
    const seat = await prepare(task)
    seat.runId += n
    seat.externalSessionId += n
    return seat
  }
  host.finish = task => {
    const id = task.reviewerId
    const findings = [{ id, text:id + n }]
    if (bad && id === 'dates') findings.push({ id:'invalid', text:' ' })
    return { ...finish(task), findings }
  }
  return host
}

for (const retry of ['direct', 'reverse']) {
  test('partial paired failure blocks ' + retry + ' retry on the underlying board', async () => {
    const b = pinned(), calls = []
    let second
    const wrapper = { sessions:b.sessions, reveal:b.reveal,
      seal(id, rows, receipt) {
        if (receipt.reviewerId === 'dates') second = receipt
        b.seal(id, rows, receipt)
        calls.push(receipt.reviewerId)
      } }
    await assert.rejects(collectPaired(wrapper, 'sample', attempt(1, true)), /nonblank/)
    assert.deepEqual(calls, ['time'])
    assert.ok(second)
    if (retry === 'direct') {
      const replacement = { ...second, runHash:hash('run-dates2'), sessionHash:hash('external-dates2'),
        denialHash:hash('another'), deniedAt:new Date().toISOString() }
      assert.throws(() => b.seal(second.taskId, [{ id:'dates', text:'dates2' }], replacement), /expected sealed collection/)
    } else {
      wrapper.sessions.reverse()
      await assert.rejects(collectPaired(wrapper, 'sample', attempt(2)), /expected sealed collection/)
      assert.deepEqual(calls, ['time'])
    }
    assert.throws(() => b.reveal(), /expected sealed collection/)
    assert.throws(() => b.beginVerification(), /expected examination/)
    assert.throws(() => b.report(), /verification required/)
  })
}

test('fresh pair survives rejected reuse and reopens with only its own findings', async t => {
  const b = pinned()
  const { reveal } = await collectPaired(b, 'sample', attempt(2))
  await assert.rejects(collectPaired(b, 'sample', attempt(3)), /expected sealed collection/)
  b.beginVerification()
  const dir = mkdtempSync(join(tmpdir(), 'pair-'))
  t.after(() => rmSync(dir, { recursive:true, force:true }))
  const { exported } = replayPacket(b.report(), join(dir, 'archive.sqlite'))
  assert.deepEqual(exported, reveal)
  assert.deepEqual(exported.map(e => e.payload.text), ['time2','dates2'])
})

test('ordinary sequential collection still allows correction after a rejected second seal', async () => {
  const b = pinned()
  let receipt
  await assert.rejects(collect({ sessions:b.sessions, reveal:b.reveal,
    seal(id, rows, r) { receipt = r; b.seal(id, rows, r) }
  }, 'sample', task => ({ ...answer(task), findings:[{ id:task.reviewerId,
    text:task.reviewerId === 'dates' ? ' ' : 'first' }] })), /nonblank/)
  b.seal(receipt.taskId, [{ id:'dates', text:'corrected' }], receipt)
  assert.deepEqual(b.reveal().map(e => e.payload.text), ['first','corrected'])
})

test('reversed pair cannot complete a pre-existing sequential seal', async () => {
  const b = pinned()
  const [first] = b.sessions
  b.seal(first.sessionId, [], { taskId:first.sessionId, reviewerId:first.reviewerId,
    revision:first.revision, pin:hash('sample'), fresh:true, isolated:true, readOnly:true,
    peerAccess:'denied', runHash:hash('prior'), sessionHash:hash('previous'),
    denialHash:hash('prior denial'), deniedAt:new Date().toISOString() })
  await assert.rejects(collectPaired({ ...b, sessions:b.sessions.reverse() }, 'sample', attempt(2)),
    /requires a fresh board/)
  assert.throws(() => b.reveal(), /missing seals/)
})

test('paired handoff withholds findings until separate reveal', async () => {
  const b = pinned()
  const adapter = rehearsal([])
  const { finish } = adapter
  adapter.finish = task => ({ ...finish(task),
    findings:[{ id:task.reviewerId, text:'private-data-' + task.reviewerId }] })
  const result = await sealPaired({ sessions:b.sessions, seal:b.seal,
    reveal() { assert.fail('premature disclosure') }
  }, 'sample', adapter)
  assert.deepEqual(Object.keys(result), ['receipts'])
  assert.equal(result.receipts.length, 2)
  assert.doesNotMatch(JSON.stringify(result), /findings|private-data|marker-|external-|run-time|run-dates/)
  assert.deepEqual(b.reveal().map(e => e.payload.text), ['private-data-time','private-data-dates'])
})

test('incomplete second receipt leaves both seats unsealed', async () => {
  const b = pinned(), calls = []
  await assert.rejects(sealPaired({ sessions:b.sessions,
    seal() { calls.push('seal') }, reveal() { calls.push('reveal') }
  }, 'sample', rehearsal([], 'incomplete')), /Unverified host receipt/)
  assert.deepEqual(calls, [])
})

test('combined acceptance seals exact terminal bytes only after bilateral controls', async () => {
  const { collectPairedTerminal } = await import('./bridge.mjs')
  for (const fault of [null, 'reverse', 'digest', 'wrong scope', 'intake bytes']) {
    const events = [], b = pinned()
    const text = ({ runId }) => '  exact ' + runId + '\n'
    const receipt = binding => ({ runId:binding.runId, sessionId:binding.sessionKey,
      turnId:'turn-' + binding.runId, terminalDisposition:'visible', rerouted:false,
      successfulToolNames:[] })
    const host = rehearsal(events, fault)
    const result = collectPairedTerminal({ sessions:b.sessions,
      seal(id, rows, receipt) {
        events.push('seal')
        if (fault === 'intake bytes' && receipt.reviewerId === 'dates')
          rows = rows.map(row => ({ ...row, text:row.text.trimEnd() }))
        return b.seal(id, rows, receipt)
      },
      reveal: () => b.reveal()
    }, 'sample', {
      ...host,
      async read({ actor, target, challenge, agentSessionKey, targetSessionKey }) {
        const observation = await host.read({ actor, target, challenge })
        return { ...observation, route:'reviewer-history', targetSessionKey,
          actorSessionKey:fault === 'wrong scope' ? 'coordinator' : agentSessionKey }
      },
      wait: binding => ({ runId:binding.runId, status:'ok', stopReason:'stop',
        terminalReceipt:receipt(binding), terminalReply:{ disposition:'visible', text:text(binding) } }),
      observe: binding => ({ ...binding, stream:'lifecycle', data:{ phase:'end',
        executionSettled:true, stopReason:'stop', terminalReceipt:receipt(binding),
        terminalReply:{ disposition:'visible',
          text:fault === 'digest' && binding.runId === 'run-dates' ? 'other' : text(binding) } } })
    })
    if (fault) {
      await assert.rejects(result, fault === 'intake bytes' ? /board intake differs/ : undefined)
      if (fault === 'intake bytes') {
        assert.equal(events.filter(e => e === 'seal').length, 2)
        assert.throws(() => b.reveal(), /missing seals/)
        const retry = rehearsal([])
        const recovered = await collectPaired(b, 'sample', retry)
        assert.equal(recovered.receipts.length, 2)
      } else assert.ok(!events.includes('seal'))
    } else {
      const { reveal } = await result
      assert.deepEqual(reveal.filter(e => e.type === 'finding').map(e => e.payload.text),
        ['  exact run-time\n', '  exact run-dates\n'])
    }
  }
})

test('single Gateway gate feeds native history and terminal adapters into the real board', async () => {
  const { collectGatewayCheckride } = await import('./bridge.mjs')
  for (const transport of ['factory', 'stock'])
  for (const fault of [null, 'peer', 'bytes', 'readonly', 'generation', ...(transport === 'stock' ? ['profile', 'profile drift'] : [])]) {
    const b = pinned(), bindings = new Map(), reads = [], seals = []
    const reply = (h, change = false) => ({ disposition:'visible',
      text: change ? 'changed' : '  native ' + h.runId + '\n' })
    const receipt = h => ({ runId:h.runId, sessionId:'gen-' + h.runId, turnId:'turn-' + h.runId,
      terminalDisposition:'visible', rerouted:false, successfulToolNames:[] })
    const result = collectGatewayCheckride({
      sessions:b.sessions, seal(...args) { seals.push(reads.length); b.seal(...args) },
      reveal:() => b.reveal()
    }, 'sample', {
      prepare(task) {
        const runId = 'run-' + task.reviewerId
        const sessionKey = 'agent:' + task.reviewerId + ':fresh'
        const marker = 'marker-' + task.reviewerId
        bindings.set(task.taskId, { runId, sessionKey, marker, sessionId:(fault === 'generation' ? 'foreign-' : 'gen-') + runId,
          profileId:fault === 'profile' ? 'shared' : task.reviewerId, readOnly:fault !== 'readonly' })
        return { ...task, runId, externalSessionId:sessionKey, marker }
      },
      resolveBinding: id => bindings.get(id),
      ...(transport === 'stock' ? { requestAsReviewer(profileId, method, params) {
        if (method === 'users.self') return { ok:true, payload:{ profile:{ id:profileId } } }
        assert.equal(method, 'iron-bird.checkride.history')
        const actor = [...bindings.values()].find(s => s.profileId === profileId)
        const target = [...bindings.values()].find(s => s.sessionKey === params.sessionKey)
        assert.equal(target.sessionId, params.sessionId)
        reads.push([actor.sessionKey, target.sessionKey])
        if (actor === target || fault === 'peer')
          return { ok:true, payload:{ ...params, markerSha256:hash(target.marker) } }
        return { ok:false, error:{ code:'FORBIDDEN', details:{ code:'SESSION_ACCESS_CHANGED' },
          message:'Session access changed; reopen the session before continuing.' } }
      } } : { createHistoryTool({ agentSessionKey, sessionReadScopeKey }) {
        assert.equal(agentSessionKey, sessionReadScopeKey)
        return { execute(_challenge, { sessionKey }) {
          reads.push([agentSessionKey, sessionKey])
          const match = [...bindings.values()].find(s => s.sessionKey === sessionKey)
          return { details:agentSessionKey === sessionKey
            ? { messages:[{ role:'user', content:match.marker }] }
            : { status:fault === 'peer' ? 'not_found' : 'forbidden', error:'native denial' } }
        } }
      } }),
      wait(h) {
        if (fault === 'profile drift' && h.runId === 'run-dates')
          [...bindings.values()].find(b => b.runId === 'run-time').profileId = 'replacement'
        return { runId:h.runId, status:'ok', stopReason:'stop',
          terminalReceipt:receipt(h), terminalReply:reply(h) }
      },
      observe: h => ({ ...h, stream:'lifecycle', data:{ phase:'end', executionSettled:true,
        stopReason:'stop', terminalReceipt:receipt(h), terminalReply:reply(h, fault === 'bytes') } })
    })
    if (fault) {
      await assert.rejects(result, fault === 'profile drift' ? /Reviewer profile changed/ : undefined)
      assert.deepEqual(seals, [])
    } else {
      const { reveal } = await result
      assert.deepEqual(seals, [6, 6])
      assert.equal(reads.filter(([actor, target]) => actor !== target).length, 2)
      assert.deepEqual(reveal.filter(e => e.type === 'finding').map(e => e.payload.text),
        ['  native run-time\n', '  native run-dates\n'])
    }
  }
})
