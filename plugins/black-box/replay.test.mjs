import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('discover and invoke only the staged Black Box artifact', t => {
  const dir = mkdtempSync(join(tmpdir(), 'iron-history-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const cwd = join(dir, 'artifact')
  execFileSync(process.execPath, [join(import.meta.dirname, 'build.mjs'), cwd])
  function digest() {
    const hash = createHash('sha256')
    for (const file of readdirSync(cwd, { recursive: true }).sort()) {
      if (file !== 'history') hash.update(file).update(readFileSync(join(cwd, file)))
    }
    return hash.digest('hex')
  }
  const before = digest()
  t.diagnostic('artifact SHA256 (sorted paths + contents): ' + before)
  const read = file => JSON.parse(readFileSync(join(cwd, file), 'utf8'))
  const manifest = read('openclaw.plugin.json')
  const pkg = read('package.json')
  assert.equal(manifest.id, 'iron-bird-black-box')
  assert.equal(pkg.name, manifest.id)
  assert.deepEqual(pkg.openclaw.extensions, ['./index.mjs'])
  assert.deepEqual(manifest.contracts.tools, ['iron_bird_history_replay'])
  const config = manifest.configSchema
  assert.equal(config.additionalProperties, false)
  assert.equal(config.required, undefined) // Plain replay requires no host config.
  assert.deepEqual(Object.keys(config.properties), ['archive'])
  const archiveConfig = config.properties.archive
  assert.equal(archiveConfig.additionalProperties, false)
  assert.deepEqual(archiveConfig.required, ['path', 'projectId', 'fileIdentity'])
  const identityConfig = archiveConfig.properties.fileIdentity
  assert.equal(identityConfig.additionalProperties, false)
  assert.deepEqual(identityConfig.required, ['dev', 'ino', 'birthtimeNs'])
  assert.deepEqual(Object.keys(identityConfig.properties), identityConfig.required)

  const sdk = join(dir, 'node_modules/openclaw')
  mkdirSync(join(dir, 'node_modules'))
  if (process.env.IRON_BIRD_SDK) {
    symlinkSync(process.env.IRON_BIRD_SDK, sdk, 'dir')
    assert.equal(JSON.parse(readFileSync(join(sdk, 'package.json'))).version, '2026.12.10')
    t.diagnostic('OpenClaw SDK 2026.12.10; simulated host')
  } else {
    mkdirSync(sdk)
    writeFileSync(join(sdk, 'package.json'), JSON.stringify({ exports: { './plugin-sdk/plugin-entry': './entry.mjs' } }))
    writeFileSync(join(sdk, 'entry.mjs'), 'export const definePluginEntry = entry => entry')
    t.diagnostic('SDK fixture; simulated host')
  }
  const missing = spawnSync(process.execPath, ['--no-experimental-sqlite', pkg.openclaw.extensions[0]],
    { cwd, encoding: 'utf8' })
  assert.equal(missing.status, 1)
  assert.match(missing.stderr, /No such built-in module: node:sqlite/)
  execFileSync(process.execPath, ['--input-type=module', '-e', 'await (' + invoke.toString() + ')()'], { cwd })
  assert.equal(digest(), before)

  // Simulate the coordinator-owned build wiring without changing the build.
  const path = join(dir, 'archive.sqlite')
  const run = (fn, ...args) => execFileSync(process.execPath,
    ['--input-type=module', '-e', 'await (' + fn.toString() + ')(...process.argv.slice(1))', ...args],
    { cwd, encoding: 'utf8' })
  const fixture = JSON.parse(run(saveArchive, path))
  const bytes = readFileSync(path)
  const files = readdirSync(dir).sort()
  run(checkArchive, JSON.stringify(fixture))
  assert.deepEqual(readFileSync(path), bytes)
  assert.deepEqual(readdirSync(dir).sort(), files)
  run(launchProbe, JSON.stringify(fixture), 'write')
  const saved = readFileSync(path)
  run(launchProbe, JSON.stringify(fixture), 'read')
  assert.deepEqual(readFileSync(path), saved)
  run(launchProbe, JSON.stringify(fixture), 'swapped')
  assert.deepEqual(readFileSync(path), saved)
})

async function invoke() {
  const { default: assert } = await import('node:assert/strict')
  const { default: entry } = await import('./index.mjs')
  assert.equal(entry.id, 'iron-bird-black-box')
  assert.throws(() => entry.register({ registerTool() { throw new Error('denied') } }), /denied/)
  const tools = []
  entry.register({ registerTool(tool) { tools.push(tool) } })
  assert.deepEqual(tools.map(t => t.name), ['iron_bird_history_replay'])
  const run = args => tools[0].execute('synthetic', args)
  const projectId = 'bench'
  const a = {
    schemaVersion: 1, projectId, id: 'z', revision: 'B', actor: 'engineer',
    source: 'inspection', timestamp: '2026-12-16T12:00Z', type: 'decision',
    payload: { text: 'Remeasure S1', alternatives: ['Accept'], rationale: 'Interval overlaps limit' },
  }
  const b = { ...a, id: 'a', revision: 2 }
  const foreign = { ...a, projectId: 'other' }
  const events = [a, b]
  // A strict adapter can close every object and require all its declared keys.
  const item = tools[0].parameters.properties.events.items
  assert.equal(item.additionalProperties, true)
  assert.ok(item.properties.payload.anyOf.every(s => s.additionalProperties === true))
  const extended = { ...a, payload: { ...a.payload, specimen: 'S1' } }
  assert.deepEqual((await run({ projectId, events: [extended] })).details.events, [extended])
  const visible = async events => (await run({ projectId, events })).content[0].text
  const summary = await visible([{ ...extended, payload:{ ...extended.payload, extra:'omit-me' } }])
  for (const part of ['Remeasure S1', 'Interval overlaps limit', 'Accept', 'Revision: "B"',
    a.timestamp, a.source, 'not archived', 'untrusted']) assert.ok(summary.includes(part), part)
  assert.doesNotMatch(summary, /omit-me/)
  assert.doesNotMatch(await visible(events), /Remeasure/)
  const long = await visible([{ ...a, payload:{ ...a.payload, text:'x'.repeat(3000),
    alternatives:Array(20).fill('choice') } }])
  assert.ok(long.length < 2000)
  assert.match(long, /shortened/)
  assert.match(long, /17 more/)
  const linked = ['challenge', 'dissent', 'evidence', 'disposition'].map(type => ({
    ...a, id: type, type, payload: { text: type, findingId: 'f',
      ...(type === 'disposition' ? { outcome: 'upheld', evidenceIds: ['evidence'] } : {}) },
  }))
  const batch = [...events, { ...a, id: 'f', type: 'finding', payload: { text: 'Check', injected: false } }, ...linked]
  for (const event of batch) {
    assert.deepEqual(Object.keys(item.properties).sort(), Object.keys(event).sort())
    assert.ok(item.properties.type.enum.includes(event.type))
    assert.ok(item.properties.revision.anyOf.some(s => s.type === (event === b ? 'integer' : 'string')))
    const keys = Object.keys(event.payload).sort()
    assert.ok(item.properties.payload.anyOf.some(s =>
      JSON.stringify(Object.keys(s.properties).sort()) === JSON.stringify(keys)))
  }
  assert.deepEqual((await run({ projectId, events: batch })).details.events, batch)
  await assert.rejects(run({ projectId, events: [...events, linked[0]] }), /Invalid finding link/)
  const result = await run({ projectId, events })
  assert.deepEqual(result.details, { projectId, events, archived: false })
  assert.match(result.content[0].text, /not archived/)
  for (const batch of [[foreign], [a, foreign]]) {
    await assert.rejects(run({ projectId, events: batch }), {
      name: 'TypeError',
      message: 'Replay rejected: a supplied event does not match the requested project. Stored history was not checked.',
    })
  }
  await assert.rejects(run({ projectId, events: [] }), /nonempty/)
  for (const bad of [[a, a], [a, { ...b, schemaVersion: 2 }],
    [a, { ...b, timestamp: '2026-02-30T00:00Z' }], [{ ...a, revision: NaN }]]) {
    await assert.rejects(run({ projectId, events: bad }))
  }
  await assert.rejects(run({ projectId, events, path: 'unexpected.sqlite' }))
  assert.deepEqual((await run({ projectId, events: [a] })).details.events, [a])
}

async function saveArchive(path) {
  const { openBlackBox } = await import('./history/index.mjs')
  const { pinArchiveFile } = await import('./history/archive-compare.mjs')
  const projectId = 'synthetic-bench'
  const finding = { schemaVersion: 1, projectId, id: 'f', revision: 1,
    actor: 'inspection-fixture', source: 'synthetic', timestamp: '2026-12-21T12:00Z',
    type: 'finding', payload: { text: 'Inconclusive', injected: false } }
  const dissent = { ...finding, id: 'd', type: 'dissent', actor: 'challenger-fixture',
    payload: { findingId: 'f', text: 'Keep the original finding' } }
  const events = [finding, dissent]
  const box = openBlackBox({ path })
  try { box.importJSON(JSON.stringify(events)) } finally { box.close() }
  console.log(JSON.stringify({ archive: { path, projectId, fileIdentity: pinArchiveFile(path) }, events }))
}

async function checkArchive(fixture) {
  const { default: assert } = await import('node:assert/strict')
  const { default: entry } = await import('./index.mjs')
  const { archive, events } = JSON.parse(fixture)
  const { projectId } = archive
  const getTool = pluginConfig => {
    let tool
    entry.register({ pluginConfig, registerTool(value) { tool = value } })
    return args => tool.execute('synthetic', args)
  }
  const run = getTool({ archive })
  const request = { projectId, events, compareArchive: true }
  assert.deepEqual((await run(request)).details, { projectId, match: true, dissent: [events[1]] })
  for (const bad of [
    { events: [events[0]] },
    { events: [...events].reverse() },
    { events: [...events, events[1]] },
    { events: [events[0], { ...events[1], actor: 'changed' }] },
    { events: [events[0], { ...events[1], projectId: 'foreign' }] },
    { projectId: 'foreign' },
  ]) {
    const result = await run({ ...request, ...bad })
    assert.deepEqual(result.details, { match: false })
    assert.doesNotMatch(JSON.stringify(result), /Keep the original finding|archive\.sqlite/)
  }
  assert.deepEqual((await getTool({})(request)).details, { match: false })
  assert.deepEqual((await getTool({ archive: { ...archive, fileIdentity: {} } })(request)).details,
    { match: false })
  await assert.rejects(run({ ...request, path: archive.path }))
  await assert.rejects(run({ ...request, fileIdentity: archive.fileIdentity }))
  assert.deepEqual((await run({ projectId, events })).details, { projectId, events, archived: false })
}

async function launchProbe(json, mode) {
  const { default: assert } = await import('node:assert/strict')
  const { default: entry } = await import('./index.mjs')
  const { archive, events } = JSON.parse(json)
  archive.recordLaunches = true
  if (mode === 'swapped') archive.fileIdentity.ino += '1'
  let hook, tool
  entry.register({ pluginConfig: { archive }, registerTool(t) { tool = t },
    on(name, fn) { assert.equal(name, 'after_tool_call'); hook = fn } })
  const { projectId } = archive
  const params = { projectId, id: 'review', scope: 'width', revision: 1, pin: 'a'.repeat(64) }
  const details = { ...params, schemaVersion: 1, assignments: [{}, {}], seats: [{}, {}],
    status: 'dispatched', replyCounts: { collected: 1, unconfirmed: 1 }, private: 'secret' }
  const call = { toolName: 'iron_bird_review_launch', params, runId: 'private-run',
    toolCallId: 'private-call', result: { details } }
  const read = (id = projectId) => tool.execute('read', { projectId: id, savedLaunches: true })
  if (mode === 'swapped') {
    await assert.rejects(read(), /unavailable/)
    assert.throws(() => hook(call), /could not record/)
    return
  }
  if (mode === 'write') {
    hook({ ...call, result: { details: { ...details, projectId: 'other' } } })
    hook({ ...call, toolName: tool.name })
    hook({ ...call, error: 'failed' })
    assert.deepEqual((await read()).details.launches, [])
    hook(call)
    return
  }
  const saved = (await read()).details.launches
  assert.equal(saved.length, 1)
  assert.equal(saved[0].payload.collected, 1)
  assert.equal(saved[0].payload.unconfirmed, 1)
  assert.doesNotMatch(JSON.stringify(saved), /secret|private-run|private-call|dissent/)
  await assert.rejects(read('other'), /unavailable/)
  await assert.rejects(tool.execute('bad', { projectId, savedLaunches: true, events }))
  await tool.execute('preview', { projectId, events })
  hook(call)
  details.replyCounts = { collected: 2, unconfirmed: 0 }
  assert.throws(() => hook(call), /could not record/)
  assert.deepEqual((await read()).details.launches, saved)
}
