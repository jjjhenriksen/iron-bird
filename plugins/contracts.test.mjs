import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { discoverPlugins } from './registry.mjs'
import { loadCompatible } from './contracts.mjs'

function fixture(t, contractVersions) {
  const root = mkdtempSync(join(tmpdir(), 'ib-contract-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'trial'))
  writeFileSync(join(root, 'registry.json'), '["trial"]')
  writeFileSync(join(root, 'trial', 'openclaw.plugin.json'),
    JSON.stringify({ id: 'trial', contractVersions }))
  return discoverPlugins(root)
}

test('select highest numeric intersection before invoking the loader once', t => {
  const registry = fixture(t, ['1.10.0', '3.0.0', '1.9.9', '1.10.2'])
  const load = t.mock.fn((entry, version) => [entry.directory, version])
  const host = Object.freeze(['2.0.0', '1.10.2', '1.9.9', '1.10.0'])
  assert.deepEqual(loadCompatible(registry, 'trial', host, load), ['trial', '1.10.2'])
  assert.equal(load.mock.callCount(), 1)
})

test('incompatible majors and disjoint minor versions never load', t => {
  const load = t.mock.fn()
  const registry = fixture(t, ['2.0.0'])
  for (const host of [['1.0.0'], ['2.1.0'], []])
    assert.throws(() => loadCompatible(registry, 'trial', host, load), /No shared/)
  assert.equal(load.mock.callCount(), 0)
})

test('missing or malformed support cannot fall back to a valid match', t => {
  const load = t.mock.fn()
  for (const list of [undefined, '1.0.0', ['1.0.0', '01.0.0'], ['1.0.0', '*']])
    assert.throws(() => loadCompatible(fixture(t, list), 'trial', ['1.0.0'], load), TypeError)
  assert.equal(load.mock.callCount(), 0)
})
