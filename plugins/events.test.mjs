import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { memoryProvider, openBlackBox } from '../packages/black-box/index.mjs'
import { receiveFinding } from './events.mjs'

const pin = { projectId: 'cart', revision: 2 }
const finding = { ...pin, schemaVersion: 1, id: 'stop', source: 'iron-bird-review-board',
  actor: 'fixture', timestamp: '2026-12-17T12:00:00Z', type: 'finding',
  payload: { text: 'Missing stop', injected: true } }
const wire = JSON.stringify(finding)

test('SQLite replay after reopen retains one finding and quarantines ID conflict', t => {
  const dir = mkdtempSync(join(tmpdir(), 'ib-events-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const path = join(dir, 'events.sqlite')
  const first = openBlackBox({ path })
  try { assert.equal(receiveFinding(first, pin, wire, assert.fail), 'delivered') }
  finally { first.close() }
  const box = openBlackBox({ path })
  try {
    assert.equal(receiveFinding(box, pin, wire, assert.fail), 'replay')
    const changed = wire.replace('Missing stop', 'Changed')
    const rejected = []
    assert.equal(receiveFinding(box, pin, changed, row => rejected.push(row)), 'quarantined')
    assert.deepEqual(rejected, [{ reason: 'conflicting event ID', json: changed }])
    assert.deepEqual(box.replay('cart'), [finding])
  } finally { box.close() }
})

test('quarantine incompatible messages before mutation; storage errors propagate', () => {
  const box = openBlackBox({ provider: memoryProvider() })
  const bad = ['{', wire.replace('"revision":2', '"revision":2.00000000000000001'),
    ...[{ revision: '2' }, { projectId: 'other' }, { schemaVersion: 2 }, { source: 'other' },
      { payload: { ...finding.payload, injected: 'false' } }, { payload: { ...finding.payload, extra: true } }
    ].map(change => JSON.stringify({ ...finding, ...change }))]
  const rejected = []
  for (const json of bad) {
    assert.equal(receiveFinding(box, pin, json, row => rejected.push(row.json)), 'quarantined')
    assert.deepEqual(box.replay('cart'), [])
    assert.deepEqual(box.replay('other'), [])
  }
  assert.deepEqual(rejected, bad)
  box.close()
  assert.throws(() => receiveFinding(box, pin, wire, assert.fail), /closed/)
})
