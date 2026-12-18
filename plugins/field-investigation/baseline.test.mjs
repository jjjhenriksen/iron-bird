import test from 'node:test'
import assert from 'node:assert/strict'
import { openDesigns } from '../../packages/core/design-fork.mjs'
import { investigateBaseline } from './baseline.mjs'

const pin = revision => ({ projectId: 'synthetic', id: 'unit', revision })
const text = revision => JSON.stringify({ components: [{ id: 'sensor', revision }] })
const designs = openDesigns([{ ...pin(1), schemaVersion: 1, parent: null, text: text('A') }])
designs.edit(pin(1), text('B'))
designs.edit(pin(2), text('C'))
const first = { slot: 'left', specimenId: 'S0', serial: 0, installedAt: 2, removedAt: 8, design: pin(1) }
const next = { ...first, installedAt: 8, removedAt: null, design: pin(2) }
const run = (at, history = [next, first], overrides = {}) =>
  investigateBaseline(designs, history, { slot: 'left', at, serial: 0, approved: pin(1), ...overrides })

test('compare approved to installed at cutover, not latest', () => {
  assert.equal(run(7).status, 'matched')
  const result = run(8)
  assert.equal(result.synthetic, true)
  assert.equal(result.status, 'different')
  assert.deepEqual(result.approved, pin(1))
  assert.deepEqual(result.installed.baseline, pin(2))
  assert.deepEqual(result.changes, [{ id: 'sensor', kind: 'changed', before: 'A', after: 'B' }])
})

test('overlap remains ambiguous even if only one serial matches', () => {
  for (const other of [next, { ...next, specimenId: 'S9', serial: 9 }]) {
    const result = run(8, [next, other])
    assert.equal(result.status, 'ambiguous')
    assert.ok(!('installed' in result || 'changes' in result))
  }
})

test('no comparison on gaps, wrong serial or invalid pins', () => {
  assert.equal(run(1).status, 'unresolved')
  assert.equal(run(8, [next], { serial: 9 }).status, 'unresolved')
  assert.throws(() => run(8, [next], { approved: pin(4) }))
  assert.throws(() => run(8, [next], { serial: -1 }))
})
