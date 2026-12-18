import test from 'node:test'
import assert from 'node:assert/strict'
import { openDesigns } from './design-fork.mjs'
import { traveler, checkTraveler } from './traveler.mjs'

const pin = { projectId: 'synthetic', id: 'fixture', revision: 1 }
const release = {
  status: 'released',
  components: [
    { role: 'drawing', id: 'D', revision: 'A' },
    { role: 'material', id: 'M', revision: 3 },
    { role: 'tolerance', id: 'T', revision: 2 }
  ],
  operations: ['Identify stock', 'Record dimensions']
}
function book(value = release) {
  return openDesigns([{ ...pin, schemaVersion: 1, parent: null, text: JSON.stringify(value) }])
}

test('ordered traveler survives reopen; superseding drawing leaves the original stale', () => {
  const designs = book()
  const saved = traveler(designs, pin)
  assert.deepEqual(saved.steps, [{ sequence: 1, text: 'Identify stock' },
    { sequence: 2, text: 'Record dimensions' }])
  assert.deepEqual(saved.pins, { drawing: { id: 'D', revision: 'A' },
    material: { id: 'M', revision: 3 }, tolerance: { id: 'T', revision: 2 } })
  const changed = structuredClone(release)
  changed.components[0].revision = 'B'
  const next = designs.edit(pin, JSON.stringify(changed))
  const reopened = openDesigns(JSON.parse(designs.save()))
  assert.deepEqual(checkTraveler(reopened, saved, next), { status: 'stale',
    changes: [{ id: 'D', kind: 'changed', before: 'A', after: 'B' }],
    replacement: { ...pin, revision: 2 } })
  assert.deepEqual(saved, traveler(reopened, pin))
  assert.equal(checkTraveler(reopened, traveler(reopened, next), next).status, 'current')
})

test('draft, ambiguous or missing pins, empty work and modified traveler fail closed', () => {
  for (const edit of [r => { r.status = 'draft' }, r => r.components.pop(),
    r => r.components.push({ ...r.components[1], id: 'extra' }),
    r => { r.components[1].revision = 0 }, r => { r.operations = [] }]) {
    const value = structuredClone(release)
    edit(value)
    assert.throws(() => traveler(book(value), pin))
  }
  const saved = traveler(book(), pin)
  saved.steps.reverse()
  assert.throws(() => checkTraveler(book(), saved, pin), /differs/)
})
