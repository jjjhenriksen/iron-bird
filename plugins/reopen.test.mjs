import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { calculateSheet } from '../packages/core/sheet.mjs'
import { reopenCalculation } from './reopen.mjs'

const sheet = { schemaVersion: 1, projectId: 'cart', id: 'arm', revision: 2, rows: [
  { kind: 'input', name: 'force', value: 12, unit: 'N' },
  { kind: 'input', name: 'length', value: 2, unit: 'm' },
  { kind: 'formula', name: 'moment', left: 'force', op: '*', right: 'length', source: 'Statics' }
] }
const saved = { sheet, evidence: calculateSheet(sheet), pluginId: 'calc', contract: '1.0.0' }
const json = JSON.stringify(saved)

test('saved evidence survives removal, stale listing and restoration', t => {
  const root = mkdtempSync(join(tmpdir(), 'ib-reopen-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const folder = join(root, 'calc')
  mkdirSync(folder)
  const list = names => writeFileSync(join(root, 'registry.json'), JSON.stringify(names))
  const offer = v => writeFileSync(join(folder, 'openclaw.plugin.json'),
    JSON.stringify({ id: 'calc', contractVersions: [v] }))
  list(['calc'])
  offer('1.0.0')
  const load = t.mock.fn(() => calculateSheet)
  const open = () => reopenCalculation(json, root, load)
  const before = open()
  renameSync(folder, join(root, 'offline'))
  assert.throws(before.recompute, /ENOENT/)
  const stale = open()
  assert.match(stale.reason, /Registry unavailable/)
  list([])
  const missing = open()
  assert.equal(missing.reason, 'Missing calculator')
  renameSync(join(root, 'offline'), folder)
  list(['calc'])
  offer('2.0.0')
  const incompatible = open()
  assert.match(incompatible.reason, /Unavailable contract/)
  for (const view of [stale, missing, incompatible]) {
    assert.deepEqual(view.saved, saved)
    assert.equal(view.recompute, null)
    assert.equal('result' in view, false)
  }
  assert.equal(load.mock.callCount(), 0)
  offer('1.0.0')
  const restored = open()
  assert.deepEqual(restored.recompute(), saved.evidence)
  assert.equal(load.mock.callCount(), 1)
})

test('wrong revision cannot masquerade as saved evidence', () => {
  const other = { ...saved.evidence, revision: 1 }
  assert.throws(() => reopenCalculation(JSON.stringify({ ...saved, evidence: other })), /revision/)
})
