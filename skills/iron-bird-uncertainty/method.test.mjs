import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { assertWorksheetEnvelope } from '../worksheet-envelope.test-support.mjs'

const doc = readFileSync(new URL('SKILL.md', import.meta.url), 'utf8')
const row = JSON.parse(doc.split('```json')[1].split('```')[0])

test('portable worksheet preserves scope, limits and next decision', () => {
  assertWorksheetEnvelope(row)
})

function decide({ reading: x, expanded: u, limits: [low, high] }) {
  if (![x, u, low, high].every(Number.isFinite) || u < 0 || low > high)
    return 'blocked'
  if (x - u >= low && x + u <= high) return 'accept'
  return x + u < low || x - u > high ? 'reject' : 'inconclusive'
}

test('point inside does not establish containment', () => {
  assert.deepEqual(row.interval, [row.reading - row.expanded, row.reading + row.expanded])
  assert.equal(decide(row), 'inconclusive')
  assert.equal(row.result, decide(row))
})

test('distinguish touching, disjoint, contained and absent uncertainty', () => {
  for (const reading of [9920, 10080])
    assert.equal(decide({ ...row, reading }), 'inconclusive')
  for (const reading of [9919, 10081])
    assert.equal(decide({ ...row, reading }), 'reject')
  assert.equal(decide({ ...row, expanded: 10 }), 'accept')
  for (const expanded of [undefined, null, -1, ''])
    assert.equal(decide({ ...row, expanded }), 'blocked')
})
