import test from 'node:test'
import assert from 'node:assert/strict'
import { openDesigns } from './design-fork.mjs'
import { traveler } from './traveler.mjs'
import { validateAssembly } from './assembly-order.mjs'

const baseline = { projectId: 'synthetic', id: 'frame', revision: 1 }
const rules = [{ requires: [], hold: false }, { requires: [1], hold: true },
  { requires: [1, 2], hold: true }]
function setup(assembly = rules) {
  const text = JSON.stringify({ status: 'released', assembly,
    components: ['drawing', 'material', 'tolerance'].map(role => ({ role, id: role, revision: 1 })),
    operations: ['Identify frame', 'Check fit', 'Attach cover'] })
  const book = openDesigns([{ ...baseline, schemaVersion: 1, parent: null, text }])
  const saved = traveler(book, baseline)
  return (events, current = baseline) => validateAssembly(book, saved,
    current === baseline ? baseline : book.edit(baseline, text), events)
}
const complete = sequence => ({ baseline, sequence, action: 'complete' })
const release = (sequence, evidenceId) => ({ baseline, sequence, action: 'release', evidenceId })
const log = [complete(1), complete(2), release(2, 'fit'), complete(3), release(3, 'cover')]

test('accept ordered completion with distinct releases including the final hold', () => {
  assert.deepEqual(setup()(log), { synthetic: true, status: 'sequence valid',
    inspections: ['fit', 'cover'] })
})

test('reject cycles, unknown prerequisites and missing hold declarations', () => {
  for (const requires of [[3], [1], [0], [99]])
    assert.throws(() => setup(rules.with(0, { requires, hold: false }))(log), /prerequisite/)
  assert.throws(() => setup(rules.with(1, { requires: [1] }))(log), /hold/)
})

test('reject bypass, early release, replay, foreign scope and stale baseline', () => {
  const check = setup()
  for (const rows of [log.slice(1), log.toSpliced(2, 1), log.slice(0, -1),
    log.toSpliced(1, 2, log[2], log[1]), [...log, log[4]],
    log.with(2, release(2, '')), log.with(4, release(3, 'fit')),
    log.with(2, { ...log[2], baseline: { ...baseline, revision: 2 } })])
    assert.throws(() => check(rows), /Expected|Unexpected|evidence/)
  assert.throws(() => check(log, 'superseded'), /Stale/)
})
