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

test('Risk and Requirements negotiate from package metadata only', t => {
  const registry = discoverPlugins()
  const load = t.mock.fn((_, v) => v)
  for (const id of ['iron-bird-risk', 'iron-bird-requirements']) {
    assert.equal(Object.hasOwn(registry.get(id).manifest, 'contractVersions'), false)
    assert.equal(loadCompatible(registry, id, ['1.0.0'], load), '1.0.0')
    assert.throws(() => loadCompatible(registry, id, ['2.0.0'], load), /No shared/)
  }
  assert.equal(load.mock.callCount(), 2)
})

test('contract metadata refuses ambiguous, mismatched or invalid offers', t => {
  const root = mkdtempSync(join(tmpdir(), 'ib-offer-'))
  t.after(() => rmSync(root, { recursive:true, force:true }))
  const dir = join(root, 'trial')
  mkdirSync(dir)
  const put = (file, data) => writeFileSync(file, JSON.stringify(data))
  put(join(root, 'registry.json'), ['trial'])
  const offer = (name, contractVersions) =>
    put(join(dir, 'package.json'), { name, ironBird:{ contractVersions } })
  const manifest = join(dir, 'openclaw.plugin.json')
  put(manifest, { id:'trial', contractVersions:['1.0.0'] })
  offer('trial', ['1.0.0'])
  assert.throws(() => discoverPlugins(root), /Ambiguous/)
  put(manifest, { id:'trial' })
  offer('other', ['1.0.0'])
  assert.throws(() => discoverPlugins(root), /Ambiguous/)
  const load = t.mock.fn()
  for (const versions of [undefined, null, ['1.0.0', '*']]) {
    offer('trial', versions)
    assert.throws(() => loadCompatible(discoverPlugins(root), 'trial', ['1.0.0'], load), TypeError)
  }
  assert.equal(load.mock.callCount(), 0)
})
