import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

test('packaged interlock receipts, violation trace and unavailable checker', async t => {
  const root = mkdtempSync(join(tmpdir(), 'workbench-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, "workbench")
  execFileSync(process.execPath, [fileURLToPath(new URL('./build.mjs', import.meta.url)), dir])
  const sdk = join(root, 'node_modules/openclaw')
  mkdirSync(sdk, { recursive: true })
  writeFileSync(join(sdk, 'package.json'), '{"exports":{"./plugin-sdk/plugin-entry":"./stub.mjs"}}')
  writeFileSync(join(sdk, 'stub.mjs'), 'export const definePluginEntry = entry => entry')
  const json = file => JSON.parse(readFileSync(join(dir, file), 'utf8'))
  const manifest = json('openclaw.plugin.json')
  const entry = json('package.json').openclaw.extensions[0]
  const plugin = (await import(pathToFileURL(join(dir, entry)))).default
  assert.equal(plugin.id, manifest.id)
  const tools = []
  plugin.register({ registerTool: tool => tools.push(tool) })
  assert.deepEqual(tools.map(tool => tool.name), manifest.contracts.tools)
  assert.equal(tools.length, 1)
  const run = model => tools[0].execute('fixture', { model })
  const good = await run('guarded')
  assert.equal(good.details.verdict, 'Passed')
  assert.equal(good.details.explored, 3)
  assert.equal(good.details.checker.version, '1.0.0')
  assert.equal(good.details.assumptions.length, 3)
  assert.equal(good.details.counterexample, undefined)
  assert.match(good.content[0].text, /No physical test/)
  const bad = await run('faulty')
  assert.equal(bad.details.verdict, 'Failed')
  assert.notEqual(bad.details.modelHash, good.details.modelHash)
  assert.deepEqual(bad.details.counterexample, ['open/off', 'closed/off', 'closed/on', 'open/on'])
  assert.match(bad.content[0].text, /Counterexample/)
  await assert.rejects(run('../checker.mjs'), /Unknown model/)
  await assert.rejects(tools[0].execute('fixture', { model: 'guarded', code: 'throw Error()' }), /only/)
  const path = join(dir, 'dist/checker.mjs')
  writeFileSync(path, 'throw Error("must not execute")')
  const changed = await run('guarded')
  assert.equal(changed.details.verdict, 'Not run')
  assert.equal(changed.details.reason, 'Checker pin mismatch')
  rmSync(path)
  const missing = await run('faulty')
  assert.equal(missing.details.verdict, 'Not run')
  assert.equal(missing.details.explored, undefined)
  assert.match(missing.content[0].text, /Checker unavailable/)
})
