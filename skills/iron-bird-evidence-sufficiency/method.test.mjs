import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const doc = readFileSync(new URL('./SKILL.md', import.meta.url), 'utf8')
const row = JSON.parse(doc.split('```json')[1].split('```')[0])

test('standalone record retains scope and next decision', () => {
  assert.match(doc, /without plugins/)
  assert.equal(row.synthetic, true)
  assert.equal(row.projectId, 'synthetic-stick-bridge')
  assert.ok(row.revision && row.id && row.source && row.next)
})

function predictions({ kg, seconds }) {
  assert.equal(seconds, 60)
  return row.hypotheses.map(h => kg <= h.capacityKgAt60s)
}

test('rival also predicts the observed hold', () => {
  assert.deepEqual(predictions(row.observed), [true, true])
  assert.equal(row.observed.held, true)
  assert.equal(row.status, 'inconclusive')
})

test('next comparison separates rivals but supplies no result', () => {
  assert.deepEqual(predictions(row.requested), [true, false])
  assert.equal(row.requested.status, 'Not run')
  assert.ok(!('held' in row.requested))
})
