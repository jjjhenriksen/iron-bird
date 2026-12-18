import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

test('standalone matched trials report uncertainty without promotion', async t => {
  const root = mkdtempSync(join(tmpdir(), 'case-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'continuous-improvement')
  execFileSync(process.execPath, [fileURLToPath(new URL('./build.mjs', import.meta.url)), dir])
  const sdk = join(root, 'node_modules/openclaw')
  mkdirSync(sdk, { recursive: true })
  writeFileSync(join(sdk, 'package.json'), '{"exports":{"./plugin-sdk/plugin-entry":"./stub.mjs"}}')
  writeFileSync(join(sdk, 'stub.mjs'), 'export const definePluginEntry = entry => entry')
  const json = file => JSON.parse(readFileSync(join(dir, file), 'utf8'))
  const manifest = json('openclaw.plugin.json')
  const { discoverPlugins } = await import('../registry.mjs')
  writeFileSync(join(root, 'registry.json'), '["continuous-improvement"]')
  assert.deepEqual([...discoverPlugins(root).keys()], ['iron-bird-continuous-improvement'])
  const entry = json('package.json').openclaw.extensions[0]
  const plugin = (await import(pathToFileURL(join(dir, entry)))).default
  assert.equal(plugin.id, manifest.id)
  const tools = []
  plugin.register({ registerTool: tool => tools.push(tool) })
  assert.deepEqual(tools.map(tool => tool.name), manifest.contracts.tools)
  assert.equal(tools.length, 1)
  assert.equal(manifest.version, json('package.json').version)
  assert.equal(tools[0].name, 'iron_bird_compare_trials')
  const { planDisagreements } = await import('../../intelligence/paired-disagreement.mjs')
  const cases = Array.from({ length: 100 }, (_, i) => ({ id: 'c' + i, content: 'Synthetic load ' + i + ' N' }))
  const rubricPin = 'a'.repeat(64)
  const { pin } = planDisagreements([], cases, rubricPin)
  const run = (revision, outcome) => ({ revision, pin, rubricPin,
    results: cases.map(({ id }, i) => ({ id, outcome: outcome(i) })) })
  const baseline = run('before', i => i < 50 ? 'correct' : 'wrong')
  const candidate = run('after', i => i === 0 ? 'abstain' : i <= 60 ? 'correct' : 'wrong')
  candidate.results.reverse()
  const input = { cases, tuning: [], rubricPin, baseline, candidate }
  const saved = structuredClone(input)
  const compare = patch => tools[0].execute('fixture', { ...input, ...patch })
  const { details, content } = await compare({})
  assert.deepEqual(details.regressions, ['c0'])
  assert.equal(details.paired, 100)
  assert.equal(details.baseline.scores.attemptedAccuracy, 0.5)
  assert.equal(details.candidate.scores.coverage, 0.99)
  assert.equal(details.candidate.scores.attemptedAccuracy, 60 / 99)
  assert.equal(details.delta, 0.1)
  assert.deepEqual(details.interval.map(x => x.toFixed(3)), ['-0.172', '0.372'])
  assert.match(content[0].text, /Synthetic only.*50\/100.*60\/100/)
  assert.match(content[0].text, /no policy change/)
  assert.equal(details.promotion, undefined)
  assert.deepEqual(input, saved)
  const none = await compare({ candidate: run('abstainer', () => 'abstain') })
  assert.equal(none.details.candidate.scores.attemptedAccuracy, null)
  await assert.rejects(compare({ promote: true }), /Unexpected/)
  await assert.rejects(compare({ cases: cases.toReversed() }), /pinned/)
  await assert.rejects(compare({ candidate: { ...candidate, rubricPin: 'b'.repeat(64) } }), /rubric/)
  await assert.rejects(compare({ candidate: baseline }), /distinct/)
  await assert.rejects(compare({ candidate: { ...candidate, results: candidate.results.slice(1) } }), /complete/)
  const tuning = [cases[0]]
  const overlap = planDisagreements(tuning, cases, rubricPin).pin
  await assert.rejects(compare({ tuning, baseline: { ...baseline, pin: overlap },
    candidate: { ...candidate, pin: overlap } }), /held-out/)
})
