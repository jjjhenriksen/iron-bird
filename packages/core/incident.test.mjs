import test from 'node:test'
import assert from 'node:assert/strict'
import { openDesigns } from './design-fork.mjs'
import { incidentConfiguration } from './incident.mjs'

const pin = revision => ({ projectId: 'synthetic', id: 'unit', revision })
const text = revision => JSON.stringify({ components: [{ id: 'sensor', revision }] })
const designs = openDesigns([{ ...pin(1), schemaVersion: 1, parent: null, text: text('A') }])
designs.edit(pin(1), text('B'))
designs.edit(pin(2), text('C'))
const saved = openDesigns(JSON.parse(designs.save()))
const first = { slot: 'left', specimenId: 'S0', serial: 0, installedAt: 2, removedAt: 8, design: pin(1) }
const next = { ...first, installedAt: 8, removedAt: null, design: pin(2) }
const lookup = (rows, at) => incidentConfiguration(saved, rows, 'left', at)

test('reconstruct a serial across a revision cutover, never the latest edit', () => {
  const history = [next, { ...first, slot: 'right', specimenId: 'S1', serial: 1 }, first]
  assert.deepEqual(lookup(history, 7), { synthetic: true, status: 'resolved', slot: 'left',
    at: 7, serial: 0, specimenId: 'S0', installedAt: 2, removedAt: 8,
    baseline: pin(1), components: [{ id: 'sensor', revision: 'A' }] })
  assert.deepEqual(lookup(history, 8).baseline, pin(2))
  assert.equal(lookup(history, 100).components[0].revision, 'B')
  const replacement = { ...next, serial: 9, specimenId: 'S9' }
  assert.equal(lookup([first, replacement], 8).serial, 9)
})

test('gaps and overlap return no candidate; invalid inputs block', () => {
  for (const rows of [[first], [next, { ...first, removedAt: 9 }], [next, next]]) {
    const result = lookup(rows, 8)
    assert.equal(result.status, 'unresolved')
    assert.ok(!('serial' in result || 'baseline' in result))
  }
  for (const change of [{ serial: -1 }, { design: pin(4) }, { removedAt: 8 },
    { design: { ...pin(2), projectId: 'other' } }])
    assert.throws(() => lookup([{ ...next, ...change }], 8))
})
