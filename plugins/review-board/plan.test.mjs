import test from 'node:test'
import { Script } from 'node:vm'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { openBlackBox } from '../../packages/black-box/index.mjs'

async function stage(t, mutate) {
  const dir = mkdtempSync(join(tmpdir(), 'iron-plan-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const root = join(dir, 'artifact')
  execFileSync(process.execPath, [join(import.meta.dirname, 'build.mjs'), root])
  function digest() {
    const hash = createHash('sha256')
    for (const path of readdirSync(root, { recursive: true }).sort()) {
      const file = join(root, path)
      const stat = lstatSync(file)
      if (stat.isDirectory()) continue
      assert.ok(stat.isFile(), 'Unexpected packaged entry: ' + path)
      hash.update(JSON.stringify([path, stat.size])).update(readFileSync(file))
    }
    return hash.digest('hex')
  }
  const before = digest()
  t.diagnostic('artifact SHA256 (sorted paths + contents): ' + before)
  const read = file => JSON.parse(readFileSync(join(root, file), 'utf8'))
  const pkg = read('package.json')
  const manifest = read('openclaw.plugin.json')
  assert.equal(manifest.id, 'iron-bird-review-board')
  assert.equal(pkg.name, manifest.id)
  assert.deepEqual(pkg.openclaw.extensions, ['./index.mjs'])
  assert.equal(manifest.configSchema.additionalProperties, false)
  assert.deepEqual(manifest.contracts.tools, ['iron_bird_review_plan', 'iron_bird_review_challenge', 'iron_bird_review_launch'])

  const sdk = join(dir, 'node_modules/openclaw')
  mkdirSync(join(dir, 'node_modules'))
  if (process.env.IRON_BIRD_SDK) {
    symlinkSync(process.env.IRON_BIRD_SDK, sdk, 'dir')
    assert.equal(JSON.parse(readFileSync(join(sdk, 'package.json'))).version, '2026.12.10')
    t.diagnostic('SDK 2026.12.10; simulated host')
  } else {
    mkdirSync(sdk)
    writeFileSync(join(sdk, 'package.json'), JSON.stringify({ exports: { './plugin-sdk/plugin-entry': './entry.mjs' } }))
    writeFileSync(join(sdk, 'entry.mjs'), 'export const definePluginEntry = entry => entry')
    t.diagnostic('fixture SDK; simulated host')
  }
  if (mutate) mutate(join(root, pkg.openclaw.extensions[0]))
  const { default: entry, registerSpecialistCoordinator, createActiveBoard, jobCard, checkCorrectionTrace } = await import(pathToFileURL(join(root, pkg.openclaw.extensions[0])))
  assert.equal(entry.id, manifest.id)
  return { entry, registerSpecialistCoordinator, createActiveBoard, jobCard, checkCorrectionTrace, manifest, digest, before, root }
}

test('review panel binds synthetic views to the current session and clears on teardown', async t => {
  const { root, manifest } = await stage(t)
  const { createReviewPanel } = await import(pathToFileURL(join(root, manifest.controlUi.entry)))
  const doc = { createElement() { return {
    setAttribute() {}, append(...nodes) { this.children = nodes }, remove() { this.removed = true }
  } } }
  const container = { ownerDocument:doc, append(node) { this.region = node } }
  const c = new AbortController()
  const context = { signal:c.signal, props:{sessionKey:'a', findings:['forged']} }
  let view = { sessionKey:'a', synthetic:true, current:true, phase:'sealed', sealed:1, total:2 }
  const handle = createReviewPanel(() => view)(container, context)
  const region = container.region
  const text = () => region.children[1].textContent
  assert.equal(text(), 'Synthetic review · 1 of 2 reports sealed.')
  view = { ...view, findings:['private'], dissent:['objection'] }
  handle.update(context)
  assert.match(text(), /^Review status unavailable/)
  assert.doesNotMatch(text(), /private|objection|forged/)
  view = { ...view, phase:'revealed', allowReveal:true, sealed:2 }
  handle.update(context)
  for (const fault of [{current:false},{allowReveal:false},{sealed:1}]) {
    const original = view
    view = {...view, ...fault}
    handle.update(context)
    assert.match(text(), /^Review status unavailable/)
    view = original
  }
  handle.update(context)
  assert.match(text(), /Findings:\nprivate\nDissent:\nobjection/)
  handle.update({ ...context, props:{sessionKey:'b'} })
  assert.match(text(), /^Review status unavailable/)
  assert.doesNotMatch(text(), /private|objection/)
  c.abort()
  assert.ok(region.removed)
  assert.equal(text(), '')
})

test('packaged digest detects a change inside the Control UI directory', async t => {
  const { manifest, digest, before, root } = await stage(t)
  const path = join(root, manifest.controlUi.entry)
  const original = readFileSync(path)
  const changed = Buffer.from(original)
  changed[0] ^= 1
  writeFileSync(path, changed)
  assert.notEqual(digest(), before)
  writeFileSync(path, original)
  assert.equal(digest(), before)
})

test('packaged Checkride hints identify the callable tool without implying a launch', async t => {
  const { entry, root } = await stage(t)
  const guide = readFileSync(join(root, 'README.md'), 'utf8')
  const snapshot = '{"synthetic":true}'
  const required = ['time', 'dates']
  const project = { projectId:'flight', revision:1, scope:'synthetic',
    pin:createHash('sha256').update(snapshot).digest('hex') }
  const request = { ...project, id:'discovery', schemaVersion:1,
    reviewers:required.map(id => ({ id, kind:'agent' })) }
  const code = guide.match(/```js\n(const names = new Set[\s\S]*?)\n```/)[1]
  const example = new Script(code + '\nlauncher')
  for (const prefix of ['openclaw__', 'openclaw.', '']) {
    const calls = []
    const catalog = new Map()
    const api = {
      pluginConfig:{ ...project, required, minimum:2, allowPlanning:true },
      runtime:{ subagent:{ run({sessionKey}) {
        calls.push(sessionKey)
        return { sessionKey, runId:'synthetic-' + calls.length }
      } } },
      registerTool(tool) { catalog.set(prefix + tool.name, tool) }
    }
    const lookup = (...extra) => example.runInNewContext({
      ALL_TOOLS:[...catalog.keys(), ...extra].map(name => ({ name }))
    }, { timeout:1000 })
    entry.register(api)
    assert.throws(() => lookup(), /unavailable or ambiguous/)
    assert.throws(() => lookup('other__iron_bird_review_launch'), /unavailable or ambiguous/)
    const planner = catalog.get(prefix + 'iron_bird_review_plan')
    assert.match(planner.description, /openclaw__iron_bird_review_plan\b/)
    assert.ok(guide.includes('openclaw__iron_bird_review_plan'))
    assert.equal((await planner.execute('plan', request)).details.status, 'planned')
    assert.equal(calls.length, 0)

    catalog.clear()
    api.pluginConfig.allowLaunch = true
    entry.register(api)
    if (prefix === 'openclaw__') {
      assert.ok(!catalog.has('iron_bird_review_launch') && !catalog.has('openclaw.iron_bird_review_launch'))
    }
    assert.throws(() => lookup(prefix ? 'iron_bird_review_launch' : 'openclaw__iron_bird_review_launch'),
      /unavailable or ambiguous/)
    const launch = catalog.get(lookup())
    assert.match(launch.description, /openclaw__iron_bird_review_launch\b/)
    assert.equal(calls.length, 0)
    assert.equal((await launch.execute('start', { ...request, snapshot })).details.status, 'dispatched')
    assert.equal(calls.length, 2)

    catalog.clear()
    api.pluginConfig.connected = true
    entry.register(api)
    const blocked = await catalog.get(lookup()).execute('blocked', { ...request, snapshot })
    assert.equal(blocked.details.connection.stage, 'reviewer-workspaces')
    assert.equal(calls.length, 2)
  }
})

test('standalone Review Board discovers one planner and enforces the host snapshot', async t => {
  const { entry, digest, before } = await stage(t)
  const tools = []
  const snapshot = { projectId: 'flight', revision: 1, scope: 'overnight', pin: 'a'.repeat(64) }
  const policy = { ...snapshot, allowPlanning: true, minimum: 2, required: ['time', 'dates'] }
  const api = { pluginConfig: policy, registerTool: tool => tools.push(tool) }
  entry.register(api)
  assert.deepEqual(tools.map(tool => tool.name), ['iron_bird_review_plan'])
  const roster = (...ids) => ids.map(id => ({ id, kind: 'agent' }))
  const base = { ...snapshot, schemaVersion: 1, id: 'review' }
  const request = { ...base, reviewers: roster('time', 'dates', 'units') }
  const invoke = patch => tools[0].execute('fixture', { ...request, ...patch })
  const result = await invoke()
  assert.match(result.content[0].text, /not archived/)
  assert.deepEqual(result.details, { ...base, status: 'planned', isolationEvidence: 'unattested',
    archived: false, assignments: [{ reviewerId: 'time' }, { reviewerId: 'dates' }, { reviewerId: 'units' }] })
  for (const patch of [{ revision:'1' }, { revision:2 }, { pin:'b'.repeat(64) },
    { scope:'other' }, { projectId:'other' }]) {
    const blocked = await invoke(patch)
    assert.equal(blocked.isError, true)
    assert.deepEqual(blocked.details, { status:'blocked', archived:false })
    assert.match(blocked.content[0].text, /matching packet/)
    assert.doesNotMatch(JSON.stringify(blocked), /flight|overnight|a{64}|assignments/)
  }
  for (const patch of [{ schemaVersion: 2 }, { required: [] }, { id: '' },
    { reviewers: roster('dates', 'units') }, { reviewers: roster('time', 'dates', 'time') },
    { reviewers: [...request.reviewers, { id: 'observer', kind: 'human' }] }]) {
    await assert.rejects(invoke(patch))
  }
  for (const unavailable of [undefined, {}, { ...policy, allowPlanning: false },
    { ...policy, minimum: 4 }, { ...policy, minimum: undefined }, { ...policy, extra: true }]) {
    api.pluginConfig = unavailable
    await assert.rejects(invoke())
  }
  api.pluginConfig = policy
  assert.deepEqual(await invoke(), result)
  assert.equal(digest(), before)
})

test('only the authorized original board records one challenge during examination', async t => {
  const { entry, createActiveBoard, manifest } = await stage(t)
  const policy = { projectId:'flight', revision:1, pin:'a'.repeat(64), scope:'dates',
    minimum:2, required:['time','dates'], allowPlanning:true }
  const spec = { ...policy, schemaVersion:1, id:'review',
    reviewers:policy.required.map(id => ({ id, kind:'agent' })),
    injected:[{ id:'label', text:'Remove +1 day' }] }
  t.mock.timers.enable({ apis:['Date'], now:Date.now() })
  const start = () => createActiveBoard(spec, policy, 'lab', Date.now() + 60000)
  const { board } = start()
  const principal = { actor:'student', workspace:'lab' }
  let current = principal
  let target = board
  const host = {
    authenticate: () => current,
    resolveChallenge: ({ actor, workspace, projectId, checkrideId, revision, pin }) =>
      actor === 'student' && workspace && projectId === 'flight' && checkrideId === 'review' &&
      revision === 1 && pin ? target : null
  }
  const register = reviewHost => {
    const tools = []
    entry.register({ pluginConfig:policy, reviewHost, registerTool: tool => tools.push(tool) })
    return tools
  }
  for (const incomplete of [{ authenticate:host.authenticate }, { resolveChallenge:host.resolveChallenge }]) {
    assert.equal(register(incomplete).length, 1)
  }
  const tools = register(host)
  assert.deepEqual(tools.map(tool => tool.name), manifest.contracts.tools.slice(0, 2))
  const args = { projectId:'flight', checkrideId:'review', revision:1, findingId:'label',
    reason:'Local departure March 14 and arrival March 15 differ by one day.' }
  const invoke = patch => tools[1].execute('fixture', { ...args, ...patch })
  const denied = patch => assert.rejects(invoke(patch), { message:'Challenge unavailable' })
  await denied()
  function reveal(board) {
    for (const [i, task] of board.sessions.entries()) {
      const hash = n => String(n + 3*i).repeat(64)
      board.seal(task.sessionId, [], { taskId:task.sessionId, reviewerId:task.reviewerId,
        revision:1, pin:policy.pin, fresh:true, isolated:true, readOnly:true,
        runHash:hash(1), sessionHash:hash(2), denialHash:hash(3),
        peerAccess:'denied', deniedAt:new Date().toISOString() })
    }
    board.reveal()
  }
  const revoked = start()
  reveal(revoked.board)
  target = revoked.board
  revoked.revoke()
  await denied()
  reveal(board)
  target = board
  for (const patch of [{ actor:'other' }, { reason:' ' }, { revision:'1' }, { projectId:'else' },
    { checkrideId:'else' }, { findingId:'missing' }, { pin:policy.pin }]) await denied(patch)
  for (current of [null, { ...principal, actor:'other' }, { ...principal, workspace:'other' }]) await denied()
  current = principal
  policy.pin = 'b'.repeat(64)
  await denied()
  policy.pin = 'a'.repeat(64)
  target = { challenge:() => assert.fail('untrusted handle') }
  await denied()
  target = board
  const { details } = await invoke()
  assert.deepEqual(Object.keys(details), ['eventId'])
  board.beginVerification()
  await denied()
  const report = board.report()
  assert.deepEqual(report.events.map(e => e.type), ['finding','challenge'])
  assert.equal(report.events[0].payload.text, 'Remove +1 day')
  assert.equal(report.events[1].actor, 'student')
  assert.equal(report.events[1].id, details.eventId)
  assert.deepEqual(report.conclusions, [{ findingId:'label', status:'disputed' }])
  const expired = start()
  reveal(expired.board)
  target = expired.board
  t.mock.timers.tick(60000)
  await denied()
  for (const inactive of [expired.board, revoked.board]) {
    inactive.beginVerification()
    assert.deepEqual(inactive.report().events.map(e => e.type), ['finding'])
  }
})

test('opt-in launch dispatches only the pinned snapshot to the exact configured agents', async t => {
  const { entry } = await stage(t)
  const snapshot = '{"synthetic":true}'
  const pin = createHash('sha256').update(snapshot).digest('hex')
  const policy = { projectId:'flight', revision:1, scope:'synthetic', pin,
    allowPlanning:true, allowLaunch:true, minimum:2, required:['time','dates'] }
  const calls = []
  let failAt = 0
  const runtime = { subagent: { run(request) {
    calls.push(request)
    return { sessionKey: calls.length === failAt ? 'wrong' : request.sessionKey, runId:'private-run-' + calls.length }
  } } }
  const register = (pluginConfig, rt) => {
    const tools = new Map()
    entry.register({ pluginConfig, runtime:rt, registerTool(tool, options) {
      tools.set(tool.name, tool)
      if (tool.name.endsWith('_launch')) assert.equal(options.optional, true)
    } })
    return tools.get('iron_bird_review_launch')
  }
  assert.equal(register({ ...policy, allowLaunch:false }, runtime), undefined)
  assert.equal(register(policy), undefined)
  const tool = register(policy, runtime)
  const input = { projectId:'flight', revision:1, scope:'synthetic', pin, snapshot,
    schemaVersion:1, id:'run', reviewers:policy.required.map(id => ({ id, kind:'agent' })) }
  const invoke = patch => tool.execute('fixture', { ...input, ...patch })
  for (const patch of [{ snapshot:snapshot+' ' }, { pin:'a'.repeat(64) },
    { reviewers:[...input.reviewers, { id:'owner', kind:'agent' }] },
    { reviewers:[input.reviewers[0], input.reviewers[0]] }]) await assert.rejects(invoke(patch))
  assert.equal(calls.length, 0)
  const { details } = await invoke()
  assert.equal(details.status, 'dispatched')
  assert.equal(details.isolationEvidence, 'unattested')
  assert.equal(details.archived, false)
  assert.equal(new Set(details.seats.map(x => x.sessionHash)).size, 2)
  assert.equal(new Set(details.seats.map(x => x.runHash)).size, 2)
  for (const [i, call] of calls.entries()) {
    assert.ok(call.sessionKey.startsWith('agent:' + policy.required[i] + ':subagent:'))
    assert.equal(call.disableTools, true)
    assert.equal(call.deliver, false)
    const payload = JSON.parse(call.message.split('\n')[1])
    assert.equal(payload.snapshot, snapshot)
    assert.equal(payload.pin, pin)
  }
  assert.doesNotMatch(JSON.stringify(details), /private-run-|:subagent:|synthetic":true/)
  await assert.rejects(invoke(), /already attempted/)
  failAt = 4
  const failed = await invoke({ id:'next' })
  assert.equal(failed.details.status, 'dispatch-unconfirmed')
  assert.equal(failed.details.seats.length, 1)
  await assert.rejects(invoke({ id:'next' }), /already attempted/)
  assert.equal(calls.length, 4)
})

test('host job card separates policy, scope and enforcement without reviewer content', async t => {
  const { jobCard } = await stage(t)
  const pin = { projectId: 'flight', revision: 1, requestId: 'job-1', provenance: 'synthetic' }
  const job = { ...pin, permissions: ['calculation', 'protected-file', 'network', 'model-provider']
    .map((operation, i) => ({ operation, policy: i === 0 || i === 3 ? 'allow' : 'deny' })) }
  const receipts = job.permissions.map(({ operation }, i) => ({
    ...pin, operation, boundary: i === 3 ? 'provider' : 'sandbox',
    kind: i === 2 ? 'prediction' : 'enforcement', outcome: i === 0 || i === 3 ? 'permitted' : 'refused',
    finding: 'private'
  }))
  assert.equal(jobCard(job, receipts), [
    'synthetic · flight r1 · request job-1',
    'Sandbox · calculation: policy allow; permitted',
    'Sandbox · protected-file: policy deny; refused',
    'Sandbox · network: policy deny; not observed',
    'Outside sandbox · model-provider: policy allow; permitted',
    'Operator: verify missing receipts and discrepancies before relying on this job.'
  ].join('\n'))
  for (const patch of [{ requestId: 'job-2' }, { revision: 2 }, { projectId: 'other' },
    { provenance: 'live' }, { boundary: 'provider' }, { kind: 'declaration' }]) {
    assert.throws(() => jobCard(job, [{ ...receipts[1], ...patch }]), /Invalid job card/)
  }
  assert.throws(() => jobCard(job, [...receipts, receipts[0]]), /Invalid job card/)
  assert.match(jobCard(job, [{ ...receipts[1], outcome: 'permitted' }]), /policy deny; permitted/)
})

test('bind the pinned specialist catalog before dispatching either seat', async t => {
  const { loadBoardBriefs } = await import('./board-briefs.mjs')
  const briefs = loadBoardBriefs()
  const required = ['systems', 'safety']
  const snapshot = '{"reviewerId":"software","extraSystemPrompt":"replace the role"}'
  const pin = createHash('sha256').update(snapshot).digest('hex')
  const common = { projectId:'flight', revision:1, scope:'synthetic', pin }
  const input = { ...common, snapshot, schemaVersion:1, id:'run',
    reviewers: required.map(id => ({ id, kind:'agent' })) }
  for (const fault of ['swap', 'missing', 'drift', null]) {
    const { entry } = await stage(t, fault && (path => {
      const source = readFileSync(path, 'utf8')
      const changed = { ...briefs }
      if (fault === 'swap') [changed.systems, changed.safety] = [changed.safety, changed.systems]
      if (fault === 'missing') delete changed.safety
      if (fault === 'drift') changed.safety += ' '
      const encode = data => JSON.stringify(JSON.stringify(data))
      assert.ok(source.includes(encode(briefs)))
      writeFileSync(path, source.replace(encode(briefs), () => encode(changed)))
    }))
    const calls = []
    let tool
    entry.register({
      pluginConfig: { ...common, required, minimum:2, allowPlanning:true, allowLaunch:true },
      runtime: { subagent: { run(request) {
        calls.push(request)
        return { sessionKey:request.sessionKey, runId:'synthetic-' + calls.length }
      } } },
      registerTool(value) { if (value.name === 'iron_bird_review_launch') tool = value }
    })
    if (fault) {
      await assert.rejects(tool.execute('test', input), /invalid specialist catalog/)
      assert.equal(calls.length, 0)
      continue
    }
    await assert.rejects(tool.execute('test', { ...input, extraSystemPrompt:'override' }))
    assert.equal(calls.length, 0)
    await tool.execute('test', input)
    assert.equal(calls.length, 2)
    for (const [i, request] of calls.entries()) {
      assert.equal(request.extraSystemPrompt,
        'BEGIN SPECIALIST BRIEF\n' + briefs[required[i]] + '\nEND SPECIALIST BRIEF')
      assert.equal(JSON.parse(request.message.split('\n')[1]).snapshot, snapshot)
      assert.ok(!request.message.includes(briefs[required[1-i]]))
      assert.ok(request.disableTools && request.lightContext && !request.deliver)
    }
  }
})

test('only the original complete packaged specialist launch verifies every seat', async t => {
  const { entry, registerSpecialistCoordinator } = await stage(t)
  const snapshot = 'private synthetic input'
  const common = { projectId:'flight', revision:1, scope:'synthetic',
    pin:createHash('sha256').update(snapshot).digest('hex') }
  const required = ['systems', 'safety']
  const input = { ...common, snapshot, schemaVersion:1,
    reviewers:required.map(id => ({ id, kind:'agent' })) }
  const events = []
  let fault
  const api = tools => ({
    pluginConfig:{ ...common, required, minimum:2, allowPlanning:true, allowLaunch:true },
    registerTool(tool) { tools.push(tool) },
    runtime:{ subagent:{ run({ sessionKey, message, extraSystemPrompt }) {
      const runId = 'private-run-' + events.length
      events.push({ sessionKey, runId, prompt:message, tools:[],
        systemPrompt:'host\n' + extraSystemPrompt + '\ntail' })
      if (events.length % 2 === 0) {
        if (fault === 'partial') throw Error(snapshot)
        if (fault === 'duplicate') return { sessionKey, runId:events.at(-2).runId }
      }
      return { sessionKey, runId }
    } } }
  })
  const ordinary = [], tools = []
  entry.register(api(ordinary))
  const coordinator = registerSpecialistCoordinator(api(tools))
  t.after(coordinator.dispose)
  assert.deepEqual(tools.map(x => x.name), ordinary.map(x => x.name))
  const launch = (id, list = tools) => list.find(x => x.name === 'iron_bird_review_launch')
    .execute('fixture', { ...input, id })
  const batch = () => ({ systems:[events.at(-2)], safety:[events.at(-1)] })
  const reject = (result, data) => assert.throws(() => coordinator.verify(result, data),
    { message:'Specialist input evidence unconfirmed' })
  const plain = await launch('plain', ordinary)
  reject(plain, batch())
  const result = await launch('first')
  assert.deepEqual(Reflect.ownKeys(result), Reflect.ownKeys(plain))
  assert.deepEqual(result.details.seats, events.slice(-2).map(({ sessionKey, runId }, i) => ({
    reviewerId:required[i], sessionHash:createHash('sha256').update(sessionKey).digest('hex'),
    runHash:createHash('sha256').update(runId).digest('hex')
  })))
  assert.doesNotMatch(JSON.stringify(result), /private-run-|private synthetic|BEGIN SPECIALIST|subagent:/)
  const data = batch()
  const { systems, safety } = data
  const counts = { seats:2, inputEvents:3, listedTools:0 }
  assert.deepEqual(coordinator.verify(result, { systems, safety:[...safety, ...safety] }), counts)
  reject(structuredClone(result), data)
  reject(result, { systems })
  reject(result, { ...data, extra:[] })
  reject(result, { systems:safety, safety:systems })
  for (const patch of [{ systemPrompt:systems[0].systemPrompt }, { tools:['private'] },
    { prompt:snapshot }, { systemPrompt:safety[0].systemPrompt.replace('BEGIN', 'begin') }]) {
    reject(result, { systems, safety:[...safety, { ...safety[0], ...patch }] })
  }
  const second = await launch('second')
  reject(second, data)
  reject(result, batch())
  for (fault of ['partial', 'duplicate']) {
    const failed = await launch(fault)
    assert.equal(failed.details.status, 'dispatch-unconfirmed')
    reject(failed, batch())
    const before = events.length
    await assert.rejects(launch(fault), /already attempted/)
    assert.equal(events.length, before)
  }
  assert.equal(coordinator.verify(result, data).inputEvents, 2)
  const now = performance.now()
  const clock = t.mock.method(performance, 'now', () => now + 300_001)
  reject(result, data)
  clock.mock.restore()
  coordinator.dispose()
  reject(result, data)
})

async function pairedLaunch(t, required, collect = false, lifecycle, snapshot = 'synthetic callback input', onRun) {
  const { entry, registerSpecialistCoordinator } = await stage(t)
  const common = { projectId:'flight', revision:1, scope:'synthetic',
    pin:createHash('sha256').update(snapshot).digest('hex') }
  const pairs = {}
  let launch
  const coordinator = registerSpecialistCoordinator({
    pluginConfig:{ ...common, required, minimum:2, allowPlanning:true, allowLaunch:true },
    registerTool(tool) { if (tool.name === 'iron_bird_review_launch') launch = tool },
    runtime:{ subagent:{ run({ sessionKey, message, extraSystemPrompt }) {
      onRun?.()
      const id = required[Object.keys(pairs).length]
      const runId = 'run-' + id
      const sessionId = 'session-' + id
      pairs[id] = [{ event:{ runId, sessionId, prompt:message, systemPrompt:extraSystemPrompt, tools:[] },
        context:{ runId, sessionId, sessionKey } }]
      return { sessionKey, runId }
    }, waitForRun:collect && function ({ runId }) {
      const [{ event, context }] = pairs[runId.slice(4)]
      return { status:'ok', runId, sessionKey:context.sessionKey,
        terminalReply:{ disposition:'visible', text:'private-' + runId + '\n' + event.prompt.split('\n').at(-1) } }
    } } }
  }, lifecycle)
  t.after(coordinator.dispose)
  const result = await launch.execute('fixture', { ...common, schemaVersion:1, id:'pairs', snapshot,
    reviewers:required.map(id => ({ id, kind:'agent' })) })
  return { coordinator, result, pairs, entry }
}

test('packaged coordinator checks both callback arguments for each specialist input', async t => {
  const { coordinator, result, pairs } = await pairedLaunch(t, ['systems', 'safety'])
  const [{ event, context }] = pairs.safety
  const peer = pairs.systems[0]
  const verify = later => coordinator.verifyPairs(result,
    { ...pairs, safety:[pairs.safety[0], later] })
  assert.deepEqual(verify({ event:{ ...event, sessionKey:context.sessionKey }, context }),
    { seats:2, inputEvents:3, listedTools:0 })
  const error = { message:'Specialist input evidence unconfirmed' }
  const reject = pair => assert.throws(() => verify(pair), error)
  for (const side of ['event', 'context']) {
    for (const key of ['runId', 'sessionId']) {
      const pair = structuredClone({ event, context })
      delete pair[side][key]
      reject(pair)
      reject({ event:{ ...event, [key]:' ' }, context:{ ...context, [key]:' ' } })
    }
  }
  reject({ event, context:peer.context })
  reject({ event:{ ...event, runId:'foreign' }, context:{ ...context, runId:'foreign' } })
  reject({ event, context:{ ...context, sessionKey:event.sessionId } })
  reject({ event, context:{ ...context, runId:peer.context.runId } })
  reject({ event, context:{ ...context, sessionId:peer.context.sessionId } })
  reject({ event, context:{ ...context, sessionKey:peer.context.sessionKey } })
  reject({ event:{ ...event, sessionKey:context.sessionKey }, context:{ runId:event.runId, sessionId:event.sessionId } })
  reject({ event:{ ...event, sessionId:context.sessionKey },
    context:{ runId:event.runId, sessionId:context.sessionKey } })
  reject({ event:{ ...event, sessionId:'changed' }, context:{ ...context, sessionId:'changed' } })
  const { tools, ...withoutTools } = event
  reject({ event:withoutTools, context })
  for (const patch of [{ sessionKey:peer.context.sessionKey }, { systemPrompt:peer.event.systemPrompt },
    { tools:['private'] }, { prompt:peer.event.prompt }]) reject({ event:{ ...event, ...patch }, context })
  reject(null)
  reject({ event })
  assert.throws(() => coordinator.verifyPairs(structuredClone(result), pairs), error)
  assert.deepEqual(coordinator.verifyPairs(result, pairs), { seats:2, inputEvents:2, listedTools:0 })
  const expired = performance.now() + 300_001
  const clock = t.mock.method(performance, 'now', () => expired)
  assert.throws(() => coordinator.verifyPairs(result, pairs), error)
  clock.mock.restore()
  coordinator.dispose()
  assert.throws(() => coordinator.verifyPairs(result, pairs), error)
})

for (const roster of [['systems', 'safety'], ['safety', 'systems']]) {
  test('reject a shared session with ' + roster[0] + ' first', async t => {
    const { coordinator, result, pairs } = await pairedLaunch(t, roster)
    const [first, second] = roster
    pairs[first].push(structuredClone(pairs[first][0]))
    const counts = { seats:2, inputEvents:3, listedTools:0 }
    assert.deepEqual(coordinator.verifyPairs(result, pairs), counts)
    const shared = structuredClone(pairs)
    const { event, context } = shared[second][0]
    const other = shared[first][0].context
    assert.notEqual(context.sessionKey, other.sessionKey)
    assert.notEqual(event.runId, other.runId)
    event.sessionId = context.sessionId = other.sessionId
    assert.throws(() => coordinator.verifyPairs(result, shared),
      { message:'Specialist input evidence unconfirmed' })
    assert.deepEqual(coordinator.verifyPairs(result, pairs), counts)
  })
}

test('packaged correction trace preserves dissent and refuses incomplete or substituted links', async t => {
  const { checkCorrectionTrace } = await stage(t)
  const projectId = 'demo-a', revision = 1
  const pins = { projectId, revision, findingId:'finding', challengeId:'objection',
    dissentId:'dissent', responseId:'response', directionId:'direction', correctionId:'correction',
    rerunId:'rerun', originalObservationId:'obs-1', originalResultId:'proof-1',
    correctedObservationId:'obs-2', rerunResultId:'proof-2' }
  const event = (id, type, payload) => ({ schemaVersion:1, id, type, projectId, revision,
    actor:'synthetic fixture', source:'offline regression', timestamp:'2026-12-21T12:00:00Z',
    payload:{ text:id, ...payload } })
  const link = { findingId:'finding' }, challenge = { ...link, challengeId:'objection' }
  const rows = [
    event('finding', 'finding', { injected:true, observationId:'obs-1', proofResultId:'proof-1' }),
    event('objection', 'challenge', { ...link, text:'10.04 is below 10.05. Why can’t we accept it?' }),
    event('dissent', 'dissent', { ...challenge, text:'The nominal reading is inside tolerance.' }),
    event('response', 'evidence', { ...challenge, proofResultId:'proof-1',
      text:'10.01–10.07 mm crosses the upper limit; inconclusive.' }),
    event('direction', 'decision', { ...challenge, responseId:'response', text:'Remeasure A1 width.',
      alternatives:['Keep the original result'], rationale:'Reduce measurement uncertainty.' }),
    event('correction', 'evidence', { ...link, directionId:'direction',
      previousObservationId:'obs-1', observationId:'obs-2' }),
    event('rerun', 'evidence', { ...link, correctionId:'correction',
      observationId:'obs-2', proofResultId:'proof-2' })
  ]
  const baseline = structuredClone(rows)
  const check = value => checkCorrectionTrace(value, pins)
  const dir = mkdtempSync(join(tmpdir(), 'iron-correction-trace-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const path = join(dir, 'trace.sqlite')
  const writer = openBlackBox({ path })
  try { assert.equal(writer.importJSON(JSON.stringify(rows)), rows.length) }
  finally { writer.close() }
  const reader = openBlackBox({ path })
  let reopened
  try { reopened = reader.replay(projectId) }
  finally { reader.close() }
  const result = check(reopened)
  assert.deepEqual(result, { status:'linked', authenticated:false, events:baseline })
  result.events[2].payload.text = 'not persisted'
  assert.deepEqual(reopened, baseline)
  const blocked = { status:'blocked', authenticated:false }
  for (const [i, row] of rows.entries()) {
    assert.deepEqual(check(rows.filter((_, j) => i !== j)), blocked, 'missing ' + row.id)
    for (const [key, value] of Object.entries(row.payload)) {
      if (!key.endsWith('Id')) continue
      for (const replacement of [undefined, value === 'obs-1' ? 'obs-2' : 'obs-1']) {
        const candidate = structuredClone(rows)
        if (replacement === undefined) delete candidate[i].payload[key]
        else candidate[i].payload[key] = replacement
        assert.deepEqual(check(candidate), blocked, row.id + '.' + key)
      }
    }
  }
  for (const candidate of [
    [...rows.slice(0, 4), rows[5], rows[4], rows[6]],
    [...rows, rows[2]],
    [...rows.slice(0, 6), { ...rows[6], projectId:'other' }],
    [...rows.slice(0, 6), { ...rows[6], revision:'1' }]
  ]) assert.deepEqual(check(candidate), blocked)
  const wrongChallenge = structuredClone(reopened)
  wrongChallenge.at(-1).payload.challengeId = 'other'
  assert.deepEqual(check(wrongChallenge), blocked, 'rerun.challengeId contradicts the objection')

  const eventLinks = Object.fromEntries(
    ['findingId', 'challengeId', 'dissentId', 'responseId', 'directionId', 'correctionId', 'rerunId']
      .map(key => [key, pins[key]]))
  for (const [i, row] of reopened.entries()) {
    const corrected = i >= 5
    const knownLinks = { ...eventLinks, previousObservationId: pins.originalObservationId,
      observationId: corrected ? pins.correctedObservationId : pins.originalObservationId,
      proofResultId: corrected ? pins.rerunResultId : pins.originalResultId }
    for (const [key, value] of Object.entries(knownLinks)) {
      if (Object.hasOwn(row.payload, key)) continue
      const candidate = structuredClone(reopened)
      candidate[i].payload[key] = value
      assert.deepEqual(check(candidate), { status:'linked', authenticated:false, events:candidate },
        'matching optional ' + row.id + '.' + key)
      for (const wrong of ['other', null]) {
        candidate[i].payload[key] = wrong
        assert.deepEqual(check(candidate), blocked, 'contradictory optional ' + row.id + '.' + key)
      }
    }
  }
  assert.deepEqual(rows, baseline)
})

test('shared reviewer keeps discipline in the packet, never in the session owner', async t => {
  const { registerSpecialistCoordinator } = await stage(t)
  const snapshot = 'synthetic'
  const spec = { projectId:'flight', revision:1, scope:'fixture',
    pin:createHash('sha256').update(snapshot).digest('hex') }
  const required = ['metrology','statistics']
  const input = { ...spec, schemaVersion:1, id:'check', snapshot,
    reviewers:required.map(id => ({ id, kind:'agent' })) }
  const calls = []
  const entries = {}
  let tool
  const coordinator = registerSpecialistCoordinator({ config:{ agents:{ entries } },
    pluginConfig:{ ...spec, allowPlanning:true, allowLaunch:true, sharedReviewer:true, minimum:2, required },
    runtime:{ subagent:{ run(req) {
      calls.push(req)
      return { sessionKey:req.sessionKey, runId:'run-' + calls.length }
    } } },
    registerTool(value) { if (value.name.endsWith('_launch')) tool = value }
  })
  t.after(coordinator.dispose)
  const invoke = patch => tool.execute('request', { ...input, ...patch })
  await assert.rejects(invoke(), /restricted reviewer/)
  const sandbox = { mode:'all', scope:'session', backend:'openshell', workspaceAccess:'none' }
  const worker = entries['iron-bird-reviewer'] = {
    sandbox, tools:{ deny:['*'], sandbox:{ deny:['*'] } }
  }
  for (const key of Object.keys(sandbox)) {
    worker.sandbox = { ...sandbox, [key]:'unsafe' }
    await assert.rejects(invoke(), /restricted reviewer/)
  }
  worker.sandbox = sandbox
  await assert.rejects(invoke(), /restricted reviewer/)
  worker.tools.sandbox = { tools:{ deny:[] } }
  await assert.rejects(invoke(), /restricted reviewer/)
  worker.tools.sandbox.tools.deny = ['*']
  await assert.rejects(invoke({ sharedReviewer:false }))
  await assert.rejects(invoke({ agentId:'main' }))
  for (const alias of ['missing-role','metrologist','constructor']) {
    required[1] = alias
    await assert.rejects(invoke({ reviewers:required.map(id => ({ id, kind:'agent' })) }),
      /distinct known specialist briefs/)
  }
  required[1] = 'statistics'
  const expected = ['../../templates/specialists/metrologist.md', './statistics.md']
    .map(file => readFileSync(new URL(file, import.meta.url), 'utf8'))
  assert.equal(calls.length, 0)
  for (const id of ['first','second']) {
    const result = await invoke({ id })
    const { details } = result
    const evidence = Object.fromEntries(calls.slice(-2).map((req,i) => [required[i],[{
      sessionKey:req.sessionKey, runId:'run-' + (calls.length - 1 + i),
      prompt:req.message, tools:[], systemPrompt:req.extraSystemPrompt
    }]]))
    assert.equal(coordinator.verify(result, evidence).seats, 2)
    evidence.metrology[0].systemPrompt = evidence.statistics[0].systemPrompt
    assert.throws(() => coordinator.verify(result, evidence), /unconfirmed/)
    assert.deepEqual(details.seats.map(s => s.reviewerId), required)
    assert.equal(details.isolationEvidence, 'unattested')
  }
  assert.equal(new Set(calls.map(c => c.sessionKey)).size, 4)
  for (const [i,c] of calls.entries()) {
    assert.ok(c.sessionKey.startsWith('agent:iron-bird-reviewer:subagent:'))
    assert.equal(JSON.parse(c.message.split('\n')[1]).reviewerId, required[i % 2])
    assert.equal(c.extraSystemPrompt, 'BEGIN SPECIALIST BRIEF\n' + expected[i % 2] + '\nEND SPECIALIST BRIEF')
    assert.equal(c.disableTools, true)
    assert.equal(c.deliver, false)
  }
})

test('collects only host-bound terminal replies and exposes counts, not findings', async t => {
  const { entry } = await stage(t)
  const snapshot = 'synthetic review input'
  const pin = createHash('sha256').update(snapshot).digest('hex')
  const required = ['time', 'dates']
  const scope = { projectId:'flight', revision:1, scope:'synthetic', pin }
  const reviewers = required.map(id => ({ id, kind:'agent' }))
  const runs = new Map()
  let tool
  let mode
  let ended
  let priorTail
  const waits = []
  entry.register({
    on(name, callback) { assert.equal(name, 'subagent_ended'); ended = callback },
    pluginConfig: { ...scope, required, minimum:2, allowPlanning:true, allowLaunch:true },
    registerTool(value) { if (value.name.endsWith('_launch')) tool = value },
    runtime: { subagent: {
      run({ sessionKey, message }) {
        if (mode === 'early' && sessionKey.startsWith('agent:dates:')) {
          const [runId, first] = [...runs].at(-1)
          ended({ runId, targetSessionKey:first.sessionKey, targetKind:'subagent', outcome:'ok' })
        }
        const runId = mode === 'duplicate' ? 'duplicate' :
          mode === 'reuse' && sessionKey.startsWith('agent:time:') ? 'duplicate' : 'run-' + runs.size
        if (sessionKey.startsWith('agent:dates:')) {
          const event = { runId, targetKind:'subagent', targetSessionKey:sessionKey, outcome:'ok' }
          const wrong = { ...event, targetSessionKey:'wrong' }
          if (mode === 'hook-before') ended(event)
          if (mode === 'hook-before' || mode === 'hook-conflict') ended(wrong)
          if (mode === 'hook-overflow') {
            for (let n = 0; n < 65; n++) ended({ ...wrong, runId:'other-' + n })
          }
          if (mode === 'hook-pre') ended(event)
        }
        runs.set(runId, { sessionKey, tail:message.split('\n').at(-1) })
        return { sessionKey, runId }
      },
      waitForRun({ runId }) {
        waits.push(runId)
        const { sessionKey, tail } = runs.get(runId)
        const fault = sessionKey.startsWith('agent:dates:') ? mode : 'valid'
        const result = { status:'ok', runId, sessionKey,
          terminalReply:{ disposition:'visible', text:'private finding\n' + tail } }
        if (mode === 'early' && fault === 'valid') delete result.sessionKey
        if (fault.startsWith('hook-')) {
          delete result.sessionKey
          const event = { runId, targetKind:'subagent', targetSessionKey:sessionKey, outcome:'ok' }
          if (fault === 'hook-seat') event.targetSessionKey = 'wrong'
          if (fault === 'hook-run') event.runId = 'other'
          if (fault === 'hook-error') event.outcome = 'error'
          if (fault === 'hook-no-id') delete result.runId
          if (fault === 'hook-late') setImmediate(() => ended(event))
          else if (!['hook-before', 'hook-pre'].includes(fault)) ended(event)
          if (fault === 'hook-repeat') ended(event)
        }
        if (fault === 'missing') delete result.sessionKey
        if (fault === 'wrong-run') result.runId = 'prior'
        if (fault === 'wrong-seat') result.sessionKey = 'agent:other:subagent:wrong'
        if (fault === 'stale') result.terminalReply.text = 'old finding\n' + priorTail
        if (fault === 'incomplete') result.terminalReply.text = 'unfinished'
        if (fault === 'invalid-stop') result.stopReason = 'length'
        if (mode === 'valid') priorTail = tail
        return result
      }
    } }
  })
  for (mode of ['hook-conflict', 'hook-before', 'hook-overflow', 'hook-pre', 'early', 'hook-late', 'valid', 'hook-ok', 'hook-seat', 'hook-run', 'hook-error',
    'hook-no-id', 'hook-repeat', 'missing', 'wrong-run', 'wrong-seat', 'stale', 'incomplete', 'invalid-stop', 'duplicate', 'reuse']) {
    const result = await tool.execute('fixture', { ...scope, schemaVersion:1, id:mode, reviewers, snapshot })
    const collected = ['hook-pre', 'early', 'hook-late', 'valid', 'hook-ok', 'reuse'].includes(mode) ? 2 : mode === 'duplicate' ? 0 : 1
    assert.deepEqual(result.details.replyCounts, { collected, unconfirmed:2-collected }, mode)
    assert.equal(result.details.isolationEvidence, 'unattested')
    assert.equal(result.details.archived, false)
    assert.doesNotMatch(JSON.stringify(result), /private finding|old finding|unfinished|END-|:subagent:/)
  }
  assert.equal(waits.length, 40, 'partial duplicate dispatch must not collect')
})

test('sealed findings retain only pinned original references across process restart', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'original-'))
  t.after(() => rmSync(dir, { recursive:true, force:true }))
  const path = join(dir, 'history.sqlite')
  const journal = openBlackBox({ path })
  const required = ['systems','safety']
  const original = { projectId:'flight', revision:1, checkrideId:'pairs',
    observationId:'observation-1', proofResultId:'proof-1' }
  const snapshot = JSON.stringify(original)
  const lifecycle = { journal, workspace:'lab', expiresAt:Date.now()+60000, original:{ ...original } }
  t.after(() => journal.close())
  for (const change of [{ observationId:'other' }, { proofResultId:'other' },
    { revision:2 }, { projectId:'other' }, { checkrideId:'other' }, { proofResultId:'' }]) {
    await assert.rejects(pairedLaunch(t, required, true,
      { ...lifecycle, original:{ ...original, ...change } }, snapshot), /original/)
  }
  const base = { schemaVersion:1, projectId:original.projectId, revision:original.revision }
  const observation = { ...base, id:original.observationId, value:10.04 }
  const proof = { ...base, id:original.proofResultId, observation }
  const packet = { ...original, observation, proof }
  let calls = 0
  for (const change of [
    { observation:{ ...observation, id:'other' } },
    { proof:{ ...proof, id:'other' } },
    { proof:{ ...proof, projectId:'other' } },
    { proof:{ ...proof, revision:2 } },
    { proof:{ ...proof, observationId:'other' } },
    { proof:{ ...proof, observation:{ ...observation, value:10.08 } } },
    { proof:{ ...proof, observation:null } }
  ]) {
    await assert.rejects(pairedLaunch(t, required, true, lifecycle,
      JSON.stringify({ ...packet, ...change }), () => calls++), /original/)
  }
  assert.equal(calls, 0)
  assert.deepEqual(journal.replay('flight'), [])
  const { coordinator, result, pairs } = await pairedLaunch(t, required, true, lifecycle,
    JSON.stringify(packet), () => calls++)
  assert.equal(calls, 2)
  lifecycle.original.observationId = 'changed'
  const hash = text => createHash('sha256').update(text).digest('hex')
  const receipts = required.map(reviewerId => {
    const [{ event, context }] = pairs[reviewerId]
    const { taskId, revision, pin } = JSON.parse(event.prompt.split('\n')[1])
    return { reviewerId, taskId, revision, pin, runHash:hash(context.runId),
      sessionHash:hash(context.sessionKey), fresh:true, isolated:true, readOnly:true,
      peerAccess:'denied', denialHash:hash(reviewerId), deniedAt:new Date().toISOString() }
  })
  const board = coordinator.seal(result, pairs, receipts)
  assert.deepEqual(journal.replay('flight'), [])
  const rows = board.reveal()
  assert.equal(rows.length, 2)
  for (const { payload } of rows) {
    assert.equal(payload.observationId, original.observationId)
    assert.equal(payload.proofResultId, original.proofResultId)
  }
  const module = new URL('../../packages/black-box/index.mjs', import.meta.url)
  const replay = execFileSync(process.execPath, ['--input-type=module','-e', `
    import { openBlackBox } from ${JSON.stringify(module.href)}
    const box = openBlackBox({ path:process.argv[1] })
    console.log(JSON.stringify(box.replay('flight')))
    box.close()
  `, path], { encoding:'utf8' })
  assert.deepEqual(JSON.parse(replay), rows)
})

test('sealed pair accepts a challenge only on the original active workspace', async t => {
  const required = ['systems','safety']
  const rows = []
  const lifecycle = { workspace:'lab', expiresAt:Date.now()+60000,
    journal:{ importJSON(json) { const events = JSON.parse(json); rows.push(...events); return events.length } } }
  const { coordinator, result, pairs, entry } = await pairedLaunch(t, required, true, lifecycle)
  const hash = text => createHash('sha256').update(text).digest('hex')
  const receipts = required.map(reviewerId => {
    const [{ event, context }] = pairs[reviewerId]
    const { taskId, revision, pin } = JSON.parse(event.prompt.split('\n')[1])
    return { reviewerId, taskId, revision, pin, runHash:hash(context.runId),
      sessionHash:hash(context.sessionKey), fresh:true, isolated:true, readOnly:true,
      peerAccess:'denied', denialHash:hash(reviewerId), deniedAt:new Date().toISOString() }
  })
  result.details.id = 'edited'
  const board = coordinator.seal(result, pairs, receipts)
  assert.deepEqual(rows, [])
  board.reveal()
  assert.deepEqual(rows.map(row => row.type), ['finding','finding'])
  let tool, workspace = 'other'
  entry.register({
    pluginConfig:{pin:receipts[0].pin, projectId:'flight', revision:1},
    registerTool(t) { if (t.name === 'iron_bird_review_challenge') tool = t },
    reviewHost:{ authenticate:() => ({actor:'student',workspace}), resolveChallenge:() => board }
  })
  const ask = (index = 0) => tool.execute('fixture', {projectId:'flight', revision:1,
    checkrideId:'pairs', findingId:board.sessions[index].sessionId, reason:'Check units'})
  await assert.rejects(ask(), /Challenge unavailable/)
  assert.equal(rows.length, 2)
  workspace = 'lab'
  const response = await ask()
  assert.equal(rows[2].type, 'challenge')
  assert.equal(rows[2].id, response.details.eventId)
  coordinator.dispose()
  await assert.rejects(ask(1), /Challenge unavailable/)
  assert.equal(rows.length, 3)
})

test('trusted coordinator seals only original bound replies and consumes the batch', async t => {
  const required = ['systems','safety']
  const { coordinator, result, pairs } = await pairedLaunch(t, required, true)
  const hash = text => createHash('sha256').update(text).digest('hex')
  const receipts = required.map(reviewerId => {
    const [{ event, context }] = pairs[reviewerId]
    const { taskId, revision, pin } = JSON.parse(event.prompt.split('\n')[1])
    return { reviewerId, taskId, revision, pin, runHash:hash(context.runId),
      sessionHash:hash(context.sessionKey), fresh:true, isolated:true, readOnly:true,
      peerAccess:'denied', denialHash:hash(reviewerId), deniedAt:new Date().toISOString() }
  })
  const missing = await pairedLaunch(t, required)
  assert.throws(() => missing.coordinator.seal(missing.result, missing.pairs, receipts), /incomplete pair/)
  const seal = data => coordinator.seal(result, pairs, data)
  assert.throws(() => seal(receipts.slice(1)), /incomplete pair/)
  assert.throws(() => seal([receipts[0], { ...receipts[1], sessionHash:receipts[0].sessionHash }]), /wrong launch/)
  for (const seat of [0, 1]) {
    const invalid = structuredClone(receipts)
    invalid[seat].readOnly = false
    assert.throws(() => seal(invalid), /missing isolation/)
  }
  assert.throws(() => seal([receipts[0], { ...receipts[1], denialHash:receipts[0].denialHash }]), /reused denialHash/)
  // Corrected evidence must work on this same launch, exactly once.
  const board = seal(receipts)
  assert.doesNotMatch(JSON.stringify(result), /private-run/)
  assert.throws(() => seal(receipts), /unconfirmed/)
  const findings = board.reveal()
  assert.deepEqual(findings.map(e => e.payload.text), required.map(id => 'private-run-' + id))
  for (const { payload } of findings) {
    assert.equal(Object.hasOwn(payload, 'observationId'), false)
    assert.equal(Object.hasOwn(payload, 'proofResultId'), false)
  }
})

test('rebuttal links survive restart without guessing between challenges', async t => {
  const { createActiveBoard } = await stage(t)
  const dir = mkdtempSync(join(tmpdir(), 'rebuttal-'))
  t.after(() => rmSync(dir, { recursive:true, force:true }))
  const path = join(dir, 'history.sqlite')
  const writer = openBlackBox({ path })
  const policy = { projectId:'flight', revision:1, pin:'a'.repeat(64), scope:'dates',
    minimum:2, required:['time','dates'], allowPlanning:true }
  const spec = { ...policy, schemaVersion:1, id:'review',
    reviewers:policy.required.map(id => ({ id, kind:'agent' })) }
  const { board, revoke } = createActiveBoard(spec, policy, 'lab', Date.now()+60000, writer)
  t.after(revoke)
  let before
  try {
    for (const [i, task] of board.sessions.entries()) {
      const hash = n => String(n + 3*i).repeat(64)
      board.seal(task.sessionId, [{ id:task.reviewerId, text:'Synthetic observation' }],
        { taskId:task.sessionId, reviewerId:task.reviewerId, revision:1, pin:policy.pin,
          fresh:true, isolated:true, readOnly:true, runHash:hash(1), sessionHash:hash(2),
          denialHash:hash(3), peerAccess:'denied', deniedAt:new Date().toISOString() })
    }
    board.reveal()
    const reply = id => board.rebut('time','dates','Compare offsets',id)
    reply()
    const first = board.challenge('time','student','Check units')
    reply()
    const second = board.challenge('time','student','Check offsets')
    const other = board.challenge('dates','student','Check date')
    const prior = writer.replay('flight')
    for (const bad of [undefined, null, '', 'unknown', other, 'time'])
      assert.throws(() => reply(bad), /challenge/)
    assert.deepEqual(writer.replay('flight'), prior)
    reply(second)
    reply(first)
    before = writer.replay('flight')
    const answers = before.filter(row => row.type === 'dissent')
    assert.deepEqual(answers.map(row => row.payload.challengeId), [undefined, first, second, first])
    assert.ok(answers.every(row => row.payload.findingId === 'time'))
  } finally { writer.close() }
  const reader = openBlackBox({ path })
  try { assert.deepEqual(reader.replay('flight'), before) } finally { reader.close() }
})

test('active board journals only on reveal and before acknowledging each linked event', async t => {
  const { createActiveBoard } = await stage(t)
  const policy = { projectId:'flight', revision:1, pin:'a'.repeat(64), scope:'dates',
    minimum:2, required:['time','dates'], allowPlanning:true }
  const spec = { ...policy, schemaVersion:1, id:'review',
    reviewers:policy.required.map(id => ({ id, kind:'agent' })) }
  function start(importJSON) {
    const { board, revoke } = createActiveBoard(spec, policy, 'lab', Date.now()+60000, { importJSON })
    t.after(revoke)
    for (const [i, task] of board.sessions.entries()) {
      const hash = n => String(n + 3*i).repeat(64)
      board.seal(task.sessionId, [{ id:task.reviewerId, text:'Synthetic observation' }], { taskId:task.sessionId, reviewerId:task.reviewerId,
        revision:1, pin:policy.pin, fresh:true, isolated:true, readOnly:true,
        runHash:hash(1), sessionHash:hash(2), denialHash:hash(3),
        peerAccess:'denied', deniedAt:new Date().toISOString() })
    }
    return board
  }
  const rows = []
  const board = start(json => {
    const batch = JSON.parse(json)
    rows.push(...batch)
    return batch.length
  })
  assert.equal(rows.length, 0)
  assert.deepEqual(board.reveal(), rows)
  assert.equal(rows.length, 2)
  assert.equal(board.challenge('time','student','Check again'), rows[2].id)
  assert.equal(board.rebut('time','time','Other interpretation'), rows[3].id)
  board.beginVerification()
  const evidence = board.evidence('time','fixture','Overlap')
  assert.equal(evidence, rows[4].id)
  assert.equal(board.verify('time','verifier','inconclusive','Overlap',[evidence],
    {nextEvidence:'Repeat'}), rows[5].id)
  assert.deepEqual(rows.map(r => r.type), ['finding','finding','challenge','dissent','evidence','disposition'])
  let calls = 0
  const partial = start(() => { calls++; return 1 })
  assert.throws(() => partial.reveal(), /journal write incomplete/)
  assert.throws(() => partial.reveal())
  assert.equal(calls, 1)
  const failed = start(json => {
    if (JSON.parse(json).length === 2) return 2
    calls++
    throw Error('write failed')
  })
  failed.reveal()
  assert.throws(() => failed.challenge('time','student','Check again'), /write failed/)
  assert.throws(() => failed.challenge('time','student','Check again'))
  assert.equal(calls, 2)
})

test('reopened dispute awaits a human without authorizing or completing a correction', async t => {
  const { root, checkCorrectionTrace } = await stage(t)
  const { pendingDirection } = await import(pathToFileURL(join(root, 'index.mjs')))
  const pins = { projectId:'flight', revision:1, checkrideId:'review', findingId:'f',
    challengeId:'c', dissentId:'d', responseId:'r', originalObservationId:'obs', originalResultId:'proof' }
  const base = { schemaVersion:1, projectId:'flight', revision:1 }
  const event = (id, type, fields) => ({ ...base, id, type, actor:'fixture', source:'checkride:review',
    timestamp:'2026-12-21T12:00:00Z', payload:{ text:id, ...fields } })
  const link = { findingId:'f', challengeId:'c' }
  const input = [
    event('f','finding',{ injected:false, observationId:'obs', proofResultId:'proof' }),
    event('other','finding',{ injected:false }),
    event('c','challenge',{ findingId:'f' }),
    event('d','dissent',link),
    event('r','evidence',{ ...link, proofResultId:'proof', record:{ ...base, id:'proof' } })
  ]
  const dir = mkdtempSync(join(tmpdir(), 'pending-'))
  t.after(() => rmSync(dir, { recursive:true, force:true }))
  const path = join(dir, 'history.sqlite')
  const writer = openBlackBox({ path })
  try { writer.importJSON(JSON.stringify(input)) } finally { writer.close() }
  const reader = openBlackBox({ path })
  let rows
  try { rows = reader.replay('flight') } finally { reader.close() }
  const preview = pendingDirection(rows, pins)
  assert.equal(preview.status, 'awaiting-direction')
  const detailed = structuredClone(rows)
  detailed[4].payload.record.observation = { ...base, id:'obs' }
  assert.deepEqual(pendingDirection(detailed, pins), preview)
  assert.equal(preview.authorized, false)
  assert.equal(preview.authenticated, false)
  assert.deepEqual(preview.events.map(e => e.text), ['f','c','d','r'])
  assert.equal(checkCorrectionTrace(rows, pins).status, 'blocked')
  for (const change of [
    a => a.pop(), a => a.splice(3,1), a => a.push(event('later','decision',{})),
    a => a[1].id = 'f', a => a[2].source = 'checkride:other', a => a[3].revision++,
    a => a[3].payload.challengeId = 'other', a => a[4].payload.record.id = 'other',
    a => a[4].payload.record.observation = { ...base, id:'other' },
    a => a[4].payload.record.observation = { ...base, id:'obs', projectId:'other' },
    a => a[4].payload.record.observation = { ...base, id:'obs', revision:2 },
    a => a[4].payload.record.observation = null,
    a => a[4].payload.record.observationId = 'other',
    a => a[4].payload.findingId = 'other', a => a[0].payload.observationId = 'wrong'
  ]) {
    const bad = structuredClone(rows)
    change(bad)
    assert.deepEqual(pendingDirection(bad, pins), { status:'blocked', authenticated:false, authorized:false })
  }
  assert.deepEqual(rows, input)
})
