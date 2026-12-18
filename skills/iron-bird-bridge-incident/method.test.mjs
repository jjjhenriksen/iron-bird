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

function order(events) {
  return events.flatMap(([a,, ,end]) =>
    events.filter(([, ,start]) => end < start).map(([b]) => [a,b]))
}

test('only load precedes both observations', () => {
  assert.deepEqual(order(row.observations), row.before)
  assert.deepEqual(order([['x','a',1,2], ['y','b',2,3]]), [])
})

test('contradictory accounts do not turn into observations', () => {
  assert.deepEqual(row.accounts[0].slice(1), row.unresolved)
  assert.deepEqual(row.accounts[1].slice(1).reverse(), row.unresolved)
  assert.match(row.inference, /hypothesis only/)
  assert.equal(row.observations.length, 3)
})
