import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const json = path => JSON.parse(readFileSync(path, 'utf8'))

function artifact(t) {
  const root = mkdtempSync(join(tmpdir(), 'proof-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'iron-bird-proof')
  execFileSync(process.execPath, [fileURLToPath(new URL('./build.mjs', import.meta.url)), dir])
  const pkg = json(join(dir, 'package.json'))
  const manifest = json(join(dir, 'openclaw.plugin.json'))
  assert.equal(pkg.name, 'iron-bird-proof')
  assert.equal(manifest.id, pkg.name)
  assert.equal(manifest.configSchema.additionalProperties, false)
  assert.deepEqual(pkg.openclaw.extensions, ['./dist/index.mjs'])
  const entry = pathToFileURL(join(dir, pkg.openclaw.extensions[0]))
  const digest = () => {
    const hash = createHash('sha256')
    for (const file of readdirSync(dir, { recursive: true }).sort()) {
      if (file !== 'dist') hash.update(file).update('\0').update(readFileSync(join(dir, file)))
    }
    return hash.digest('hex')
  }
  mkdirSync(join(root, 'node_modules'))
  return { entry, manifest, digest, sdk: join(root, 'node_modules/openclaw') }
}

test('unavailable SDK cannot register a fallback', async t => {
  const { entry, sdk } = artifact(t)
  // Shadow any ambient SDK with one lacking the required public entry.
  mkdirSync(sdk)
  writeFileSync(join(sdk, 'package.json'), '{"exports":{}}')
  await assert.rejects(import(entry), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' })
})

test('discover and invoke standalone Proof without sibling plugins', async t => {
  const { entry, manifest, digest, sdk } = artifact(t)
  const initial = digest()
  if (process.env.PROOF_SDK) {
    const root = process.env.PROOF_SDK
    assert.equal(json(join(root, 'package.json')).version, '2026.12.10')
    symlinkSync(root, sdk, 'dir')
  } else {
    mkdirSync(sdk)
    writeFileSync(join(sdk, 'package.json'), JSON.stringify({
      exports: { './plugin-sdk/plugin-entry': './entry.mjs' }
    }))
    writeFileSync(join(sdk, 'entry.mjs'), 'export const definePluginEntry = entry => entry')
  }
  t.diagnostic((process.env.PROOF_SDK ? 'SDK 2026.12.10' : 'stub') + ' SHA256 ' + initial)
  const plugin = (await import(entry)).default
  assert.equal(plugin.id, manifest.id)
  assert.throws(() => plugin.register({}), /unavailable/)
  assert.throws(() => plugin.register({ registerTool() { throw new Error('denied') } }), /denied/)
  const tools = []
  plugin.register({ registerTool: tool => tools.push(tool) })
  assert.deepEqual(tools.map(tool => tool.name), manifest.contracts.tools)
  assert.deepEqual(manifest.contracts.tools, ['iron_bird_verify_contract'])
  const run = args => tools[0].execute('synthetic', args)
  // Construct caller data with only the shipped library.
  const { inspectionContract, inspect } = await import(new URL('./inspection.mjs', entry))
  const scope = { specimenId: 'S1', designRevision: 'B', asBuilt: 'B',
    conditions: '21 C', dimension: 'width' }
  const contract = inspectionContract('bench', 1, { ...scope, nominal: 10, tolerance: 0.05 })
  const observation = { ...scope, schemaVersion: 1, id: 'm1', projectId: 'bench', revision: 1,
    source: 'bench', author: 'fixture', recordedAt: '2026-12-01T12:00Z', unit: 'mm',
    value: 10.04, expandedUncertainty: 0.03 }
  const { details: first, content } = await run({ contract, observation })
  assert.match(content[0].text, /inconclusive.*10.01.*10.07/)
  assert.doesNotMatch(content[0].text, /reliance blocked/i)
  const mismatch = await run({ contract, observation: { ...observation, specimenId: 'S2' } })
  assert.equal(mismatch.details.status, 'blocked')
  assert.equal(mismatch.details.interval, undefined)
  assert.equal(mismatch.details.reason,
    'Observation scope mismatch: specimenId. Supply a fresh inspection for S1 under drawing B.')
  const combined = await run({ contract, observation: {
    ...observation, specimenId: 'S2', revision: '1', designRevision: 'C', conditions: '22 C'
  } })
  assert.equal(combined.details.status, 'blocked')
  assert.equal(combined.details.reason,
    'Observation scope mismatch: revision, specimenId, designRevision, conditions. Supply a fresh inspection for S1 under drawing B.')
  assert.doesNotMatch(content[0].text, /scope mismatch/i)
  assert.equal(mismatch.content[0].text,
    'Proof check ran. Reliance blocked: ' + mismatch.details.reason + ' No physical measurement was made.')
  assert.deepEqual(first.interval, [10.01, 10.07])
  assert.deepEqual(first.observation, observation)
  const next = { ...observation, id: 'm2', recordedAt: '2026-12-01T13:00Z',
    value: 10.03, expandedUncertainty: 0.01 }
  // Closing nested objects must not erase any of the shipped v1 fields.
  function checkFields(schema, value) {
    if (Array.isArray(value)) {
      for (const item of value) checkFields(schema.items, item)
    } else if (value && typeof value === 'object') {
      assert.deepEqual(Object.keys(schema.properties).sort(), Object.keys(value).sort())
      assert.deepEqual([...schema.required].sort(), Object.keys(value).sort())
      for (const [key, item] of Object.entries(value)) checkFields(schema.properties[key], item)
    } else {
      assert.ok((schema.anyOf ?? [schema]).some(s => s.type === typeof value ||
        (s.type === 'integer' && Number.isInteger(value))))
    }
  }
  const { properties, required } = tools[0].parameters
  assert.deepEqual(required, ['contract'])
  checkFields(properties.contract, contract)
  checkFields(properties.observation, next)
  checkFields(properties.previousResult, first)
  const repeat = observation => run({ contract, observation, previousResult: first })
  assert.equal((await repeat(next)).details.status, 'accepted')
  for (const patch of [{ id: 'm1' }, { recordedAt: '2026-02-30T12:00Z' },
    { specimenId: 'S2' }, { revision: '1' }, { unit: 'cm' }]) {
    assert.equal((await repeat({ ...next, ...patch })).details.status, 'blocked')
  }
  assert.equal((await run({ contract })).details.status, 'blocked')
  await assert.rejects(run({ contract, authorized: true }), TypeError)
  await assert.rejects(run({ contract: { ...contract, schemaVersion: 2 }, observation }), TypeError)
  await assert.rejects(repeat({ ...next, expandedUncertainty: -1 }), TypeError)
  // A correct new interval cannot repair a contradictory prior result.
  const original = { ...observation, value: 10.1, expandedUncertainty: 0.01 }
  const fresh = { ...next, value: 10 }
  for (const [name, check] of Object.entries({
    inspect: (reading, prior) => inspect(contract, reading, prior),
    packaged: async (reading, prior) => (await run({ contract, observation: reading,
      ...(prior === undefined ? {} : { previousResult: prior }) })).details
  })) {
    const prior = await check(original)
    assert.equal(prior.status, 'rejected')
    assert.equal((await check(fresh)).status, 'accepted')
    for (const [status, result] of [
      ['rejected', prior], ['inconclusive', await check(observation)],
      ['accepted', await check({ ...original, value: 10 })]
    ]) {
      assert.equal(result.status, status)
      const supplied = { ...result, id: 'prior-1', recordedAt: '2026-12-01T14:01:00+02:00' }
      assert.equal((await check(fresh, supplied)).status, 'accepted', name + ' after ' + status)
    }
    assert.equal((await check({ ...fresh, id: original.id }, prior)).status, 'blocked')
    assert.equal((await check({ ...fresh, recordedAt: '2026-12-01T11:59Z' }, prior)).status, 'blocked')
    for (const [field, value] of Object.entries({
      id: ' ', recordedAt: 'not-a-date',
      'contract.projectId': 'other', projectId: 'other', revision: 2, contractId: 'other',
      contractRevision: 2, 'observation.projectId': 'other', 'observation.specimenId': 'S2',
      'observation.revision': 2, status: 'accepted', interval: [9.99, 10.01],
      allowed: [9, 11], needsObservation: true, 'observation.expandedUncertainty': -1
    })) {
      await t.test(name + ' blocks contradictory prior ' + field, async () => {
        const changed = structuredClone(prior)
        const [key, nested] = field.split('.')
        if (nested) changed[key][nested] = value
        else changed[key] = value
        const blocked = await check(fresh, changed)
        assert.equal(blocked.status, 'blocked')
        assert.equal(blocked.interval, undefined)
      })
    }
  }
  assert.equal(digest(), initial)
})
