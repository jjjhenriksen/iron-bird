import test from 'node:test'
import assert from 'node:assert/strict'
import { openDesigns } from '../packages/core/design-fork.mjs'
import { changePlanner } from './change-plan.mjs'

const baseline = { projectId: 'synthetic', id: 'A', revision: 1 }
const candidate = { ...baseline, revision: 2 }
const confirmed = { baseline, candidate, confirmed: true }
function history() {
  const text = JSON.stringify({ components: [{ id: 'motor', revision: 1 }, { id: 'belt', revision: 1 }] })
  const book = openDesigns([{ ...baseline, schemaVersion: 1, parent: null, text }])
  book.edit(baseline, JSON.stringify({ components: [{ id: 'motor', revision: 2 }] }))
  book.edit(candidate, text)
  return book
}

test('exact threshold previews confirmed pins once despite a newer revision', () => {
  const book = history()
  const before = book.save()
  const preview = changePlanner(book, 2)
  assert.equal(preview({ ...confirmed, confirmed: 'true' }), null)
  assert.deepEqual(preview(confirmed), {
    baseline, candidate, change: 2, threshold: 2, unit: 'components',
    changes: [{ id: 'belt', kind: 'removed', before: 1, after: null },
      { id: 'motor', kind: 'changed', before: 1, after: 2 }],
    reasons: ['threshold'], depth: 'deep', status: 'Not run'
  })
  assert.equal(preview(structuredClone(confirmed)), null)
  const next = preview({ confirmed: true, baseline: candidate, candidate: { ...candidate, revision: 3 } })
  assert.equal(next.changes[0].kind, 'added')
  assert.equal(preview(confirmed), null)
  assert.equal(book.save(), before)
})

test('ignore claimed magnitude, reject absent pins and invalid policy', () => {
  const book = history()
  const preview = changePlanner(book, 3)
  assert.equal(preview({ ...confirmed, change: 99, threshold: 1 }), null)
  assert.throws(() => preview({ ...confirmed, candidate: { ...candidate, revision: 4 } }), /Unknown design/)
  assert.throws(() => changePlanner(book, 0)(confirmed), /invalid change or threshold/)
  assert.equal(changePlanner(book, 1)(confirmed).depth, 'deep')
})
