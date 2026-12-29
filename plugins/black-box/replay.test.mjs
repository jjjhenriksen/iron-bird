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
  assert.equal(tools[0].parameters.properties.timeline.type, 'boolean')
  const preview = async events => {
    const result = await run({ projectId, events, timeline: true })
    assert.deepEqual(result.details, { projectId, events, archived: false })
    return result.content[0].text
  }
  const [challenge, dissent, evidence, disposition] = linked
  const finding = batch[2]
  const late = { ...dissent, revision: 2, actor: 'second reviewer', timestamp: '2026-12-15T08:00-08:00',
    private: 'omit-me', payload: { ...dissent.payload, text: 'Check again', evidenceIds: ['omit-me'] } }
  const pair = [finding, late]
  const count = 'Replayed 2 supplied events in memory; not archived.'
  assert.equal(await visible(pair), count)
  assert.equal((await run({ projectId, events: pair, timeline: false })).content[0].text, count)
  assert.equal((await run(Object.assign(Object.create({ timeline: true }), { projectId, events: pair }))).content[0].text, count)
  const linkedText = await preview(pair)
  assert.match(linkedText, /not archived.*Append order.*"bench".*Untrusted.*no verdict/)
  assert.match(linkedText, /#1 finding "f" · revision "B".*injected false.*"Check"\n#2 dissent "dissent" · revision 2/)
  assert.ok(linkedText.includes('actor "second reviewer" · source "inspection" · time "' + late.timestamp +
    '" · finding #1 "f" · "Check again"'))
  assert.doesNotMatch(linkedText, /omit-me|omitted/)
  const full = await preview([finding, challenge, evidence, disposition, late, extended])
  assert.match(full, /#2 challenge .*finding #1 "f"/)
  assert.match(full, /#3 evidence .*finding #1 "f"/)
  assert.match(full, /#4 disposition .*finding #1 "f" · recorded outcome "upheld" · evidence #3 "evidence"/)
  assert.match(full, /#5 dissent .*"Check again"\n#6 decision .*"Remeasure S1"/)
  assert.doesNotMatch(full, /Interval overlaps limit|Accept|S1" · finding|specimen|omitted/)

  const noisy = { ...finding, id: 'f\n"\u202e', actor: '\u2066crew\u2069', source: 's\u0085ource',
    payload: { text: 'line\r\n#2 false\u2028row\u2029\u001b', injected: true } }
  const quoted = await preview([noisy, { ...late, payload: { ...late.payload, findingId: noisy.id } }])
  assert.equal(quoted.split('\n').length, 4)
  assert.doesNotMatch(quoted, /[\r\u001b\u0085\u2028\u2029\u202e\u2066\u2069]/u)
  for (const escaped of ['finding #1 "f\\n\\"\\u202e"', '\\u2066crew\\u2069', 's\\u0085ource',
    'injected true', 'line\\r\\n#2 false\\u2028row\\u2029\\u001b']) assert.ok(quoted.includes(escaped))

  const many = [finding, challenge, evidence, a, b, dissent, disposition,
    ...['1', '2', '3'].map(id => ({ ...late, id }))]
  const partial = await preview(many)
  assert.match(partial, /#3 evidence .*\n… 4 events omitted \(dissent: 1, decisions: 2, dispositions: 1\).\n#8 dissent /)
  assert.match(partial, /#10 dissent .*finding #1 "f" · "Check again"/)
  assert.doesNotMatch(partial, /Remeasure|upheld|omit-me/)
  const huge = '🔧'.repeat(3000)
  const bigFinding = { ...finding, id: huge + 'f' }
  const bigEvidence = [1, 2, 3].map(n => ({ ...evidence, id: huge + n,
    payload: { ...evidence.payload, findingId: bigFinding.id } }))
  const large = await preview([bigFinding, ...bigEvidence, ...Array.from({ length: 50 }, (_, n) => ({
    ...disposition, id: huge + 'd' + n, actor: huge, source: huge, revision: huge,
    payload: { ...disposition.payload, findingId: bigFinding.id, text: huge,
      evidenceIds: bigEvidence.map(e => e.id) }
  }))])
  assert.ok(large.isWellFormed() && large.length < 6144)
  // The omitted middle starts with the third evidence record (#4).
  assert.match(large, /48 events omitted \(dissent: 0, decisions: 0, dispositions: 47\)/)
  assert.match(large, /#54 disposition .*finding #1 .*shortened.*evidence #2 .*#3 .*1 more omitted/)
  assert.match(large, /details.events/)
  for (const invalid of [[finding], [finding, foreign], [finding, finding], [late, finding],
    [finding, disposition], [finding, { ...late, timestamp: '2026-02-30T00:00Z' }]]) {
    await assert.rejects(run({ projectId, timeline: true, events: invalid }))
  }
  for (const timeline of [1, 'true', null, undefined])
    await assert.rejects(run({ projectId, timeline, events: pair }), /timeline/)
  await assert.rejects(run({ projectId, timeline: true, events: pair, path: 'unexpected.sqlite' }))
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
  for (const timeline of [true, false]) {
    await assert.rejects(run({ ...request, timeline }), /timeline/)
    await assert.rejects(run({ ...request, timeline, events: [...events].reverse() }), /timeline/)
  }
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
  await assert.rejects(tool.execute('bad', { projectId, savedLaunches: true, timeline: true }))
  await assert.rejects(tool.execute('bad', { projectId, savedLaunches: true, timeline: true, events }))
  await tool.execute('preview', { projectId, events })
  hook(call)
  details.replyCounts = { collected: 2, unconfirmed: 0 }
  assert.throws(() => hook(call), /could not record/)
  assert.deepEqual((await read()).details.launches, saved)
}
