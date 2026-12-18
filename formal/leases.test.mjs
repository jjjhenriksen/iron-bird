import test from 'node:test'
import assert from 'node:assert/strict'
import { reviewerSlots } from '../packages/checkride/slots.mjs'

// Strings acquire tenant/job pairs. Numbers complete a prior admission
// by call index, even after release. Replay each prefix from empty state.
const pairs = ['Aa', 'Ab', 'Ba', 'Bb']
function check(limit, calls) {
  const acquire = reviewerSlots(limit)
  const issued = []
  for (const [i, op] of calls.entries()) {
    const prior = calls.slice(0, i)
    const context = JSON.stringify({ limit, calls, i })
    if (typeof op === 'number') {
      assert.equal(issued[op].complete(), !prior.includes(op), context)
      continue
    }
    const active = Object.keys(issued).map(Number)
      .filter(j => !prior.includes(j) && calls[j][0] === op[0])
    const expected = active.some(j => calls[j] === op) ? 'active'
      : active.length >= limit ? 'deferred' : 'admitted'
    const result = acquire(op[0], op[1])
    assert.equal(result.status, expected, context)
    if (expected === 'admitted') issued[i] = result
    else assert.equal(result.complete, undefined, context)
  }
  return Object.keys(issued).map(Number)
}

for (const limit of [1, 2]) {
  test('single coordinator lease histories through five calls, limit ' + limit, t => {
    const counts = [0, 0, 0, 0, 0]
    function visit(calls) {
      const completions = check(limit, calls)
      if (calls.length === 5) return
      for (const op of [...pairs, ...completions]) {
        counts[calls.length]++
        visit([...calls, op])
      }
    }
    visit([])
    assert.deepEqual(counts, limit === 1 ? [4, 20, 108, 620, 3724] : [4, 20, 112, 684, 4472])
    t.diagnostic('Histories by length: ' + counts.join(', '))
  })
}
