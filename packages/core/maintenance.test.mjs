import test from 'node:test'
import assert from 'node:assert/strict'
import { openDesigns } from './design-fork.mjs'
import { maintenanceStatus } from './maintenance.mjs'

const design = { projectId: 'synthetic', id: 'fixture', revision: 1 }
const text = (days, cycleLimit) => JSON.stringify({ components: [], maintenance: { days, cycleLimit } })
const designs = openDesigns([{ ...design, schemaVersion: 1, parent: null, text: text(2, 10) }])
designs.edit(design, text(90, 100))
const service = { design, serial: 0, date: '2028-02-28', cycles: 100 }
const early = '2028-02-29'
const due = '2028-03-01'
const reading = { design, serial: 0, date: early, cycles: 109 }
const check = (date, cycles) => maintenanceStatus(designs, service, date, { ...reading, date, cycles })

test('use pinned limits across leap day; trigger either boundary or both', () => {
  const before = check(early, 109)
  assert.equal(before.status, 'current')
  assert.equal(before.dueDate, due)
  assert.equal(before.dueCycles, 110)
  for (const [date, cycles, triggers] of [[early, 110, ['cycles']], [due, 109, ['calendar']],
    [due, 110, ['calendar', 'cycles']]]) {
    const result = check(date, cycles)
    assert.equal(result.status, 'due')
    assert.deepEqual(result.triggers, triggers)
  }
})

test('missing, rolled back, stale or unrelated counters cannot imply current', () => {
  for (const sample of [undefined, ...[{ cycles: 99 }, { serial: 1 }, { date: service.date },
    { cycles: null }, { cycles: 109.5 }, { design: { ...design, revision: 2 } }]
    .map(change => ({ ...reading, ...change }))]) {
    assert.equal(maintenanceStatus(designs, service, early, sample).status, 'unknown')
    assert.equal(maintenanceStatus(designs, service, due, sample).status, 'due')
  }
  assert.equal(maintenanceStatus(designs, { ...service, cycles: null }, early, reading).status, 'unknown')
})

test('reject malformed dates, reversed chronology and counter overflow', () => {
  for (const date of ['2028-02-30', '2028-02-27', '2028-03-01T00:00Z'])
    assert.throws(() => check(date, 100), RangeError)
  assert.throws(() => maintenanceStatus(designs, { ...service, cycles: Number.MAX_SAFE_INTEGER }, early), RangeError)
})
