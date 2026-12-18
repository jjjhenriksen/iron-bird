import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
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
      if (statSync(join(cwd, file)).isFile()) hash.update(file).update(readFileSync(join(cwd, file)))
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
  assert.equal(manifest.configSchema.additionalProperties, false)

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
