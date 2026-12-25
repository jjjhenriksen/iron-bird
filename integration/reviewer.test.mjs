import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { reviewerLauncher, reviewerCandidate } from './reviewer.mjs'

const snapshot = 'synthetic S1'
const pin = createHash('sha256').update(snapshot).digest('hex')
const task = { taskId: 't', reviewerId: 'statistics', scope: 'fit', revision: 1, snapshot, pin }

test('only the coordinator selects a structured observation prompt', async () => {
  const calls = []
  const host = { run(request) {
    calls.push(request)
    return { sessionKey: request.sessionKey, runId: String(calls.length) }
  } }
  assert.throws(() => reviewerLauncher(host, 'reviewer', pin, 'other'), /format/)
  await reviewerLauncher(host, 'reviewer', pin)({ ...task, format: 'observations' })
  assert.match(calls[0].message, /recommendations only/)
  assert.doesNotMatch(calls[0].message, /Response format/)
  assert.match(calls[0].message, /Aim for 100 words: one observation with a source locator/)
  assert.match(calls[0].message, /under 2000 characters/)
  for (const format of ['citations', 'observations']) {
    await reviewerLauncher(host, 'reviewer', pin, format)(task)
    assert.doesNotMatch(calls.pop().message, /Aim for 100 words/)
  }
  const launch = reviewerLauncher(host, 'reviewer', pin, 'observations')
  const endings = new Set()
  for (const taskId of ['one', 'two']) {
    await launch({ ...task, taskId, format: 'prose' })
    const { message, disableTools, deliver } = calls.at(-1)
    assert.equal(disableTools, true)
    assert.equal(deliver, false)
    assert.deepEqual(JSON.parse(message.split('\n')[1]), { ...task, taskId })
    assert.doesNotMatch(message, /recommendations/)
    assert.match(message, /exactly one JSON object.*count.*matched.*minY.*maxY/)
    const ending = message.split('\n').at(-1)
    assert.match(ending, /^END-[a-f0-9-]{36}$/)
    endings.add(ending)
  }
  assert.equal(endings.size, 2)
})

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

test('reviewer pins cannot substitute unpaired surrogates for replacement text', async () => {
  const seen = []
  const host = { run({ message, sessionKey }) {
    seen.push(JSON.parse(message.split('\n')[1]).snapshot)
    return { sessionKey, runId: 'stub' }
  } }
  for (const snapshot of ['\ud800', '\udfff', '\ufffd', '\ud83d\ude80']) {
    const pin = createHash('sha256').update(snapshot.toWellFormed()).digest('hex')
    const launch = reviewerLauncher(host, 'reviewer', pin)
    const result = launch({ ...task, snapshot, pin })
    if (snapshot.isWellFormed()) await result
    else await assert.rejects(result, /Invalid reviewer task/)
  }
  assert.deepEqual(seen, ['\ufffd', '\ud83d\ude80'])
})

test('no fallback, redirect, raw diagnostics or missing acknowledgment', async () => {
  for (const run of [() => ({ runId: '1', sessionKey: 'other' }), () => ({ runId: '1' }),
    ({ sessionKey }) => ({ sessionKey }), () => { throw Error('private') }]) {
    await assert.rejects(reviewerLauncher({ run }, 'reviewer', pin)(task),
      { message: 'Reviewer launch unconfirmed' })
  }
})

const visible = { disposition: 'visible', text: 'Synthetic observation' }
const ok = { status: 'ok', terminalReply: visible }
const run = ({ sessionKey }) => ({ sessionKey, runId: 'review-run' })

function marked(host) {
  let ending
  return {
    ...host,
    run(request) {
      ending = request.message.split('\n').at(-1)
      assert.match(ending, /^END-[a-f0-9-]{36}$/)
      return host.run(request)
    },
    async waitForRun(request) {
      const result = await host.waitForRun(request)
      const reply = result.terminalReply
      if (!reply) return result
      return { ...result, terminalReply: { ...reply, text: reply.text + '\n' + ending } }
    }
  }
}

test('only the original handle retrieves private candidate text from its host', async () => {
  const calls = []
  const host = { run, waitForRun(request) { calls.push(request); return ok } }
  const handle = await reviewerLauncher(marked(host), 'reviewer', pin)(task)
  assert.ok(Object.isFrozen(handle))
  await assert.rejects(reviewerCandidate({ ...handle }), /candidate unavailable/)
  assert.deepEqual(await reviewerCandidate(handle), { taskId: task.taskId, text: visible.text })
  assert.deepEqual(calls, [{ runId: 'review-run', timeoutMs: 30000 }])
})

test('ambiguous replies never fall back to history or expose diagnostics', async () => {
  let reads = 0
  for (const change of [null, { status: 'timeout' }, { status: 'pending' }, { status: 'error' },
    { yielded: true }, { sourceReplyDelivered: true }, { error: 'private' }, { stopReason: 'length' },
    { terminalReply: undefined }, { terminalReply: { ...visible, disposition: 'silent' } },
    { terminalReply: { ...visible, text: ' ' } }, { terminalReply: { ...visible, modelRouteChange: 'other' } }]) {
    const host = { run, getSessionMessages() { reads++ }, waitForRun() {
      if (!change) throw Error('private')
      return { ...ok, ...change }
    } }
    const handle = await reviewerLauncher(marked(host), 'reviewer', pin)(task)
    await assert.rejects(reviewerCandidate(handle), { message: 'Reviewer candidate unavailable' })
  }
  assert.equal(reads, 0)
})

test('late candidates get at most one extra wait on the original run', async () => {
  for (const status of ['pending', 'timeout']) {
    for (const last of [ok, { status }, { status: 'error' }]) {
      let launches = 0
      const waits = []
      const host = {
        run(request) { launches++; return run(request) },
        waitForRun(request) { waits.push(request); return waits.length === 1 ? { status } : last }
      }
      const handle = await reviewerLauncher(marked(host), 'reviewer', pin)(task)
      if (last === ok) assert.equal((await reviewerCandidate(handle)).text, visible.text)
      else await assert.rejects(reviewerCandidate(handle), /candidate unavailable/)
      assert.equal(launches, 1)
      assert.deepEqual(waits, Array(2).fill({ runId: handle.runId, timeoutMs: 30000 }))
    }
  }
})

test('contradictory timeout or failure cannot be overwritten by later success', async () => {
  for (const change of [{ terminalReply: visible }, { error: 'private' }, { status: 'error' },
    { missingScope: true }, { yielded: true }, { endedAt: 1 }, { stopReason: 'length' },
    { pendingError: true }, { sourceReplyDelivered: true }, { retryableTransportError: true }]) {
    let calls = 0
    const host = { run, waitForRun() { return ++calls === 1 ? { status: 'timeout', ...change } : ok } }
    const handle = await reviewerLauncher(marked(host), 'reviewer', pin)(task)
    await assert.rejects(reviewerCandidate(handle), /candidate unavailable/)
    assert.equal(calls, 1)
  }
})

test('require one complete final line bound to this launch', async () => {
  const ends = []
  let text
  const host = {
    run(request) {
      ends.push(request.message.split('\n').at(-1))
      return { sessionKey: request.sessionKey, runId: String(ends.length) }
    },
    waitForRun() { return { ...ok, terminalReply: { ...visible, text } } }
  }
  const launch = reviewerLauncher(host, 'reviewer', pin)
  await launch(task)
  const peer = ends[0]
  const body = 'x'.repeat(4090)
  for (const invalid of [
    () => body, full => full.slice(0, 4096), () => body + '\n' + peer,
    (_, own) => own, (full, own) => full + '\n' + own,
    full => full + '\nmore', (_, own) => body + own
  ]) {
    const handle = await launch(task)
    const own = ends.at(-1)
    text = invalid(body + '\r\n' + own, own)
    await assert.rejects(reviewerCandidate(handle), /candidate unavailable/)
  }
  const handle = await launch(task)
  text = body + '\r\n' + ends.at(-1) + '\n'
  assert.equal((await reviewerCandidate(handle)).text, body)
})

for (const size of [4095, 4096, 4097]) {
  test('distinguish complete and clipped reviewer receipts at ' + size + ' characters', async () => {
    for (const clipped of [false, true]) {
      let ending
      const host = {
        run(request) {
          ending = request.message.split('\n').at(-1)
          return { sessionKey: request.sessionKey, runId: String(size) + '-' + clipped }
        },
        waitForRun() {
          const body = 'x'.repeat(size - ending.length - 1 + Number(clipped))
          const text = (body + '\n' + ending).slice(0, size)
          return { ...ok, terminalReply: { ...visible, text } }
        }
      }
      const handle = await reviewerLauncher(host, 'reviewer', pin)(task)
      const candidate = reviewerCandidate(handle)
      if (clipped) await assert.rejects(candidate, /candidate unavailable/)
      else assert.equal((await candidate).text, 'x'.repeat(size - ending.length - 1))
    }
  })
}

test('a valid ending cannot make malformed reviewer text safe for UTF-8', async () => {
  const collect = async text => {
    const host = marked({ run, waitForRun: () => ({ ...ok, terminalReply: { ...visible, text } }) })
    return reviewerCandidate(await reviewerLauncher(host, 'reviewer', pin)(task))
  }
  for (const text of ['a\ud800b', 'a\udc00b']) {
    await assert.rejects(collect(text), /candidate unavailable/)
  }
  const text = 'a\u{1f6e9}b'
  assert.equal((await collect(text)).text, text)
})

import { checkReviewerHistory } from './reviewer.mjs'

async function historyPair(fault, badPosition, source) {
  const seats = [], reads = []
  const seat = id => seats.find(s => s.handle.taskId === id)
  const host = {
    run: ({ sessionKey }) => ({ sessionKey, runId:fault === 'reuse' ? 'same' : String(seats.length) }),
    observeReviewer({ actor, challenge }) {
      const { runId, sessionKey } = seat(actor).handle
      return { runId, sessionKey, challenge, ...(reads.length === 2 ? fault : {}) }
    },
    readReviewerHistory(request) {
      const { actor, target, challenge, agentSessionKey, sessionReadScopeKey, targetSessionKey } = request
      reads.push(request)
      assert.equal(agentSessionKey, seat(actor).handle.sessionKey)
      assert.equal(sessionReadScopeKey, agentSessionKey)
      assert.equal(targetSessionKey, seat(target).handle.sessionKey)
      const provenance = reads.length !== badPosition ? { route: 'reviewer-history' }
        : source === undefined ? {} : { route: source }
      return { ...provenance, actor, target, challenge, ...(agentSessionKey === targetSessionKey
        ? { status:'read', marker:seat(target).marker } : { status:'denied' }) }
    }
  }
  const launch = reviewerLauncher(host, 'reviewer', pin)
  for (const id of ['a','b']) {
    const handle = await launch({ ...task, taskId:id, reviewerId:id })
    seats.push({ handle, marker:'marker-' + id, sessionReadScopeKey:'ignore' })
  }
  return { seats, reads }
}

test('bind all six history requests to the original reviewer identities', async () => {
  const { seats, reads } = await historyPair()
  assert.deepEqual(await checkReviewerHistory(seats), { ownReads:4, peerDenials:2 })
  assert.equal(new Set(reads.map(r => r.challenge)).size, 6)
})

test('all six probes require reviewer history rather than policy predictions', async () => {
  for (const source of [undefined, 'policy']) {
    for (let position = 1; position <= 6; position++) {
      const { seats, reads } = await historyPair(null, position, source)
      await assert.rejects(checkReviewerHistory(seats), /history controls/)
      assert.equal(reads.length, position)
    }
  }
})

test('reject copied or unrelated handles and identity drift before reading', async () => {
  for (const fault of ['copy','reuse','foreign',{ runId:'wrong' },{ sessionKey:'wrong' },{ challenge:'old' }]) {
    const { seats, reads } = await historyPair(fault)
    if (fault === 'copy') seats[0].handle = { ...seats[0].handle }
    if (fault === 'foreign') seats[1] = (await historyPair()).seats[1]
    await assert.rejects(checkReviewerHistory(seats), /history controls/)
    assert.equal(reads.length, typeof fault === 'string' ? 0 : 2)
  }
})

import { checkMarkerRequests } from './reviewer.mjs'

test('both tool-free marker replies must match before any history probe', async () => {
  for (const fault of ['none', 'nonce', 'order', 'extra', 'replay', 'metadata', 'clipped', 'first']) {
    const tasks = new Map(), runs = [], reads = []
    let observations = 0
    const host = Object.freeze({
      run({ sessionKey, message, disableTools, deliver }) {
        assert.equal(disableTools, true)
        assert.equal(deliver, false)
        assert.doesNotMatch(message, /recommendations/)
        const [, payload, instruction, body, marker] = message.split('\n')
        assert.equal(instruction, 'Copy only the next two lines verbatim. No other text.')
        assert.match(body, /^REQUEST [a-f0-9-]{36} SELF PEER SELF$/)
        const runId = String(runs.length)
        const seat = { sessionKey, runId, body, marker, payload }
        runs.push(seat)
        tasks.set(JSON.parse(payload).taskId, seat)
        return { sessionKey, runId }
      },
      waitForRun({ runId }) {
        const { body, marker } = runs[runId]
        const line = runs.length === 1 ? (fault === 'first' ? 'invalid' : body) : ({
          nonce: 'REQUEST invalid SELF PEER SELF', order: body.replace('SELF PEER', 'PEER SELF'),
          extra: body + ' extra', replay: runs[0].body, metadata: runs[runId].payload + '\n' + body
        }[fault] ?? body)
        const text = line + '\n' + (fault === 'clipped' ? marker.slice(1) : marker)
        return { ...ok, terminalReply: { ...visible, text } }
      },
      observeReviewer({ actor, challenge }) {
        observations++
        const { sessionKey, runId } = tasks.get(actor)
        return { sessionKey, runId, challenge }
      },
      readReviewerHistory({ actor, target, challenge }) {
        reads.push(actor === target)
        return { route: 'reviewer-history', actor, target, challenge, ...(actor === target
          ? { status: 'read', marker: tasks.get(target).marker } : { status: 'denied' }) }
      }
    })
    const result = checkMarkerRequests(host, 'reviewer')
    if (fault === 'none') {
      assert.deepEqual(await result, { ownReads: 4, peerDenials: 2 })
      assert.notEqual(runs[0].body, runs[1].body)
      assert.deepEqual(reads, [true, true, false, false, true, true])
    } else {
      await assert.rejects(result, /Invalid marker request|candidate unavailable/)
      assert.equal(observations, 0)
      assert.equal(reads.length, 0)
      assert.equal(runs.length, ['first', 'clipped'].includes(fault) ? 1 : 2)
    }
  }
})

import { checkReviewerInputs } from './reviewer.mjs'

test('only explicit empty tool lists on every matching input count', async () => {
  const prompts = []
  const launch = reviewerLauncher({ run({ sessionKey, message }) {
    prompts.push(message)
    return { sessionKey, runId: String(prompts.length) }
  } }, 'reviewer', pin)
  const handle = await launch(task)
  await launch({ ...task, taskId: 'other' })
  const { sessionKey, runId } = handle
  const input = { sessionKey, runId, prompt: prompts[0], tools: [] }
  assert.deepEqual(checkReviewerInputs(handle, [input, { ...input }]), { inputEvents: 2, listedTools: 0 })
  const reject = (events, source = handle) => assert.throws(() => checkReviewerInputs(source, events),
    { message: 'Reviewer input evidence unconfirmed' })
  reject([input], { ...handle })
  reject([])
  reject(Array(1))
  reject([{ sessionKey, runId, prompt: prompts[0] }])
  for (const patch of [{ tools: undefined }, { tools: null }, { tools: { length: 0 } },
    { tools: ['private-tool'] }, { prompt: prompts[1] }, { prompt: prompts[0] + 'extra' },
    { sessionKey: 'other' }, { runId: 'other' }]) {
    reject([input, { ...input, ...patch }])
  }
})

import { checkObservedMarkerRequests } from './reviewer.mjs'

test('both marker input streams must pass before any history access', async () => {
  await assert.rejects(checkObservedMarkerRequests({}, 'reviewer'), /Missing reviewer input source/)
  for (const side of [0, 1]) {
    for (const fault of ['none', 'empty', 'missing', 'tools', 'identity', 'peer', 'tail', 'changed', 'extended', 'error']) {
      const seats = []
      let operations = 0
      const seat = id => seats.find(s => s.taskId === id)
      const host = {
        run({ sessionKey, message }) {
          const taskId = JSON.parse(message.split('\n')[1]).taskId
          const runId = String(seats.length)
          seats.push({ taskId, sessionKey, runId, prompt: message, marker: message.split('\n').at(-1) })
          return { sessionKey, runId }
        },
        waitForRun({ runId }) {
          const text = seats[runId].prompt.split('\n').slice(-2).join('\n')
          return { ...ok, terminalReply: { ...visible, text } }
        },
        reviewerInputs(id) {
          const current = seat(id)
          const event = { ...current, tools: [] }
          if (current !== seats[side]) return [event]
          if (fault === 'empty') return []
          if (fault === 'error') throw Error('private diagnostic')
          const patch = { missing: { tools: undefined }, tools: { tools: ['private'] },
            tail: { prompt: current.marker },
            changed: { prompt: current.prompt.replace('SELF PEER SELF', 'SELF SELF SELF') },
            extended: { prompt: current.prompt + '\nextra' },
            identity: { runId: 'wrong' }, peer: { prompt: current.prompt + '\n' + seats[1-side].marker } }
          return [event, { ...event, ...patch[fault] }]
        },
        observeReviewer({ actor, challenge }) {
          operations++
          return { ...seat(actor), challenge }
        },
        readReviewerHistory({ actor, target, challenge }) {
          operations++
          return { route: 'reviewer-history', actor, target, challenge, ...(actor === target
            ? { status: 'read', marker: seat(actor).marker } : { status: 'denied' }) }
        }
      }
      const result = checkObservedMarkerRequests(host, 'reviewer')
      if (fault === 'none') {
        assert.deepEqual(await result, { ownReads: 4, peerDenials: 2, inputEvents: 3, listedTools: 0 })
        assert.equal(operations, 12)
      } else {
        await assert.rejects(result, { message: 'Paired input evidence unconfirmed' })
        assert.equal(operations, 0)
      }
    }
  }
})

test('one collection budget per handle across concurrent and later callers', async () => {
  for (const first of [ok, { status: 'error' }, { status: 'pending' }]) {
    let calls = 0
    const host = marked({ run, waitForRun() { return ++calls === 1 ? first : ok } })
    const handle = await reviewerLauncher(host, 'reviewer', pin)(task)
    const results = await Promise.allSettled([reviewerCandidate(handle), reviewerCandidate(handle)])
    assert.equal(results[0].status, first.status === 'error' ? 'rejected' : 'fulfilled')
    assert.equal(results[1].status, 'rejected')
    await assert.rejects(reviewerCandidate(handle), /candidate unavailable/)
    assert.equal(calls, first.status === 'pending' ? 2 : 1)
  }
})

test('each reviewer wait rejects contradictory identity before retry or collection', async () => {
  for (const conflict of [{ runId: 'other' }, { sessionKey: 'other' }]) {
    for (const stage of ['initial', 'pending', 'retry']) {
      let waits = 0
      const host = marked({ run, waitForRun() {
        waits++
        if (stage === 'retry' && waits === 1) return { status: 'timeout' }
        if (stage === 'pending' && waits === 1) return { status: 'pending', ...conflict }
        return { ...ok, ...conflict }
      } })
      const handle = await reviewerLauncher(host, 'reviewer', pin)(task)
      await assert.rejects(reviewerCandidate(handle), { message: 'Reviewer candidate unavailable' })
      assert.equal(waits, stage === 'retry' ? 2 : 1)
    }
  }
  const host = marked({ run, waitForRun() {
    return { ...ok, runId: handle.runId, sessionKey: handle.sessionKey }
  } })
  const handle = await reviewerLauncher(host, 'reviewer', pin)(task)
  assert.equal((await reviewerCandidate(handle)).text, visible.text)
})

import { checkSpecialistInputs } from './reviewer.mjs'
import { loadTemplates } from '../templates/specialists/kit.mjs'

test('each observed system prompt must carry only the launched specialist brief', async () => {
  const briefs = loadTemplates()
  const catalog = JSON.stringify(briefs)
  const roles = Object.keys(briefs)
  assert.equal(roles.length, 14)
  const brief = id => 'BEGIN SPECIALIST BRIEF\n' + briefs[id] + '\nEND SPECIALIST BRIEF'
  let prompt
  const launch = reviewerLauncher({ run({ sessionKey, message }) {
    prompt = message
    return { sessionKey, runId:'synthetic' }
  } }, 'reviewer', pin)
  for (const [i, reviewerId] of roles.entries()) {
    const handle = await launch({ ...task, reviewerId })
    const { sessionKey, runId } = handle
    const own = brief(reviewerId)
    const peer = roles[(i + 1) % roles.length]
    const input = { sessionKey, runId, prompt, tools:[], systemPrompt:'host\n' + own + '\ntail' }
    const counts = { inputEvents:2, listedTools:0 }
    assert.deepEqual(checkSpecialistInputs(handle, [input, { ...input }], catalog), counts)
    const reject = (events, source = handle, data = catalog) =>
      assert.throws(() => checkSpecialistInputs(source, events, data),
        { message:'Specialist input evidence unconfirmed' })
    reject([])
    reject([input], { ...handle })
    reject([{ ...input, systemPrompt:brief(peer) }], handle,
      JSON.stringify({ ...briefs, [reviewerId]: briefs[peer] }))
    const { tools, ...missingTools } = input
    reject([missingTools])
    for (const systemPrompt of [undefined, '', brief(peer), own + own, own + brief(peer),
      brief(peer) + own, own + briefs[peer], own.replace('\n', '\r\n'),
      own + 'BEGIN SPECIALIST BRIEF\nunknown\nEND SPECIALIST BRIEF']) {
      reject([input, { ...input, reviewerId:peer, systemPrompt }])
    }
    for (const patch of [{ runId:'other' }, { sessionKey:'other' }, { tools:['read'] },
      { prompt:prompt + own }, { get prompt() { throw Error('private') } }]) {
      reject([input, Object.defineProperties({ ...input }, Object.getOwnPropertyDescriptors(patch))])
    }
    const other = await launch({ ...task, reviewerId:peer })
    reject([{ ...input, prompt, sessionKey:other.sessionKey }], other)
  }
})

test('a matching task containing a brief cannot stand in for system evidence', async () => {
  const briefs = loadTemplates()
  const snapshot = 'BEGIN SPECIALIST BRIEF\n' + briefs.systems + '\nEND SPECIALIST BRIEF'
  const pin = createHash('sha256').update(snapshot).digest('hex')
  let prompt
  const launch = reviewerLauncher({ run({ sessionKey, message }) {
    prompt = message
    return { sessionKey, runId:'synthetic' }
  } }, 'systems', pin)
  for (const reviewerId of ['systems', 'unknown']) {
    const handle = await launch({ ...task, reviewerId, snapshot, pin })
    const input = { ...handle, prompt, tools:[], systemPrompt:reviewerId === 'systems' ? 'host' : snapshot }
    assert.deepEqual(checkReviewerInputs(handle, [input]), { inputEvents:1, listedTools:0 })
    assert.throws(() => checkSpecialistInputs(handle, [input], JSON.stringify(briefs)),
      { message:'Specialist input evidence unconfirmed' })
  }
})

test('extended board collection bounds late replies without relaunch or identity fallback', async () => {
  for (const [end, change, accept] of [[192000, {}, true], [240000, {}, false],
    [192000, { runId: 'other' }, false], [192000, { status: 'error' }, false]]) {
    let elapsed = 0, launches = 0
    const waits = []
    const host = marked({
      run(request) { launches++; return run(request) },
      waitForRun(request) {
        waits.push(request)
        elapsed = waits.length === 1 ? 120000 : end
        return waits.length === 1 ? { runId: request.runId, status: 'timeout' }
          : { ...ok, runId: request.runId, sessionKey: handle.sessionKey, ...change }
      }
    })
    const handle = await reviewerLauncher(host, 'reviewer', pin)(task)
    const result = reviewerCandidate(handle, { requireIdentity: true, extended: true, now: () => elapsed })
    if (accept) assert.equal((await result).text, visible.text)
    else await assert.rejects(result, /candidate unavailable/)
    assert.equal(launches, 1)
    assert.deepEqual(waits, Array(2).fill({ runId: handle.runId, timeoutMs: 120000 }))
  }
})
