import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'

async function stage(t) {
  const dir = mkdtempSync(join(tmpdir(), 'iron-plan-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const root = join(dir, 'artifact')
  execFileSync(process.execPath, [join(import.meta.dirname, 'build.mjs'), root])
  function digest() {
    const hash = createHash('sha256')
    for (const file of readdirSync(root, { recursive: true }).sort()) {
      if (file !== 'checkride') hash.update(file).update(readFileSync(join(root, file)))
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
  assert.deepEqual(manifest.contracts.tools, ['iron_bird_review_plan', 'iron_bird_review_challenge'])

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
  const { default: entry, createActiveBoard } = await import(pathToFileURL(join(root, pkg.openclaw.extensions[0])))
  assert.equal(entry.id, manifest.id)
  return { entry, createActiveBoard, manifest, digest, before }
}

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
  for (const patch of [{ schemaVersion: 2 }, { revision: '1' }, { pin: 'b'.repeat(64) },
    { scope: 'other' }, { projectId: 'other' }, { required: [] }, { id: '' },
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
  assert.deepEqual(tools.map(tool => tool.name), manifest.contracts.tools)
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
