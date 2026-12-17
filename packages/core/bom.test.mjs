import test from 'node:test'
import assert from 'node:assert/strict'
import { compareBom } from './bom.mjs'

const shaft = { position: 'A', partId: 'shaft', revision: 'B', quantity: 1 }
const nut = { position: 'B', partId: 'nut', revision: 'A', quantity: 2 }

test('substitution, omission and extra remain distinct even with a relocated part', () => {
  const actual = [{ ...nut, position: 'C' }, { ...shaft, partId: 'spare' }]
  const diff = compareBom([nut, shaft], actual)
  assert.deepEqual(diff.map(d => [d.position, ...d.changes]),
    [['A', 'substitution'], ['B', 'omission'], ['C', 'extra']])
  assert.equal(diff[0].expected.partId, 'shaft')
  assert.equal(diff[0].installed.partId, 'spare')
  assert.equal(diff[1].installed, null)
  assert.equal(diff[2].expected, null)
  assert.deepEqual(compareBom([shaft, nut], actual.reverse()), diff)
})

test('row order alone is not a deviation', () => {
  assert.deepEqual(compareBom([nut, shaft], [shaft, nut]), [])
})

test('revision and quantity can change independently or together', () => {
  for (const patch of [{ revision: 'C' }, { quantity: 3 }, { revision: 'C', quantity: 3 }]) {
    const [change] = compareBom([nut], [{ ...nut, ...patch }])
    assert.deepEqual(change.changes, Object.keys(patch))
  }
})

test('reject ambiguous positions and invalid counts on either side', () => {
  for (const rows of [[nut, nut], ...[0, -1, 1.5, '2', 2 ** 53].map(quantity => [{ ...nut, quantity }])]) {
    assert.throws(() => compareBom(rows, []), TypeError)
    assert.throws(() => compareBom([], rows), TypeError)
  }
})
