import test from 'node:test'
import assert from 'node:assert/strict'
import { revisionAtSerial } from './index.mjs'

const a = { first: 1, last: 99, revision: 'A' }
const b = { first: 100, last: 150, revision: 'B' }

test('inclusive serial cutover does not depend on source order', () => {
  const table = Object.freeze([b, a])
  assert.equal(revisionAtSerial(table, 99), 'A')
  assert.equal(revisionAtSerial(table, 100), 'B')
  assert.equal(revisionAtSerial([{ first: 0, last: 0, revision: 1 }], 0), 1)
})

test('reject overlaps even beyond an otherwise unique match', () => {
  for (const first of [100, 115, 150]) {
    assert.throws(() => revisionAtSerial([a, b, { first, last: 150, revision: 'C' }], 99), /overlap/)
  }
})

test('no fallback for gaps, invalid serials or malformed ranges', () => {
  assert.throws(() => revisionAtSerial([a, { ...b, first: 101 }], 100), RangeError)
  for (const serial of [-1, 1.5, '99', 2 ** 53]) {
    assert.throws(() => revisionAtSerial([a], serial), TypeError)
  }
  for (const bad of [null, { ...b, last: 99 }, { ...b, revision: '' }]) {
    assert.throws(() => revisionAtSerial([a, bad], 1), TypeError)
  }
})

test('paired ranges agree with explicit serial membership', () => {
  const serials = [0, 1, 2, 3, 4]
  const ranges = serials.flatMap(first => serials.slice(first).map(last => ({ first, last })))
  for (const left of ranges) for (const right of ranges) {
    const table = [{ ...left, revision: 'A' }, { ...right, revision: 'B' }]
    const members = serials.map(n => table.filter(r => n >= r.first && n <= r.last))
    const overlap = members.some(rows => rows.length > 1)
    for (const n of serials) {
      const lookup = () => revisionAtSerial(table, n)
      if (overlap) assert.throws(lookup, /overlap/)
      else if (!members[n].length) assert.throws(lookup, RangeError)
      else assert.equal(lookup(), members[n][0].revision)
    }
  }
})
