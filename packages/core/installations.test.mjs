import test from 'node:test'
import assert from 'node:assert/strict'
import { specimenAt } from './installations.mjs'

const old = { slot: 'drive', specimenId: 'shaft-A', installedAt: 0, removedAt: 10 }
const replacement = { slot: 'drive', specimenId: 'shaft-B', installedAt: 10, removedAt: null }

test('replacement takes over exactly at removal, independent of input order', () => {
  const history = Object.freeze([replacement, old, { ...old, slot: 'fan', specimenId: 'fan-C' }])
  assert.equal(specimenAt(history, 'drive', 9), 'shaft-A')
  assert.equal(specimenAt(history, 'drive', 10), 'shaft-B')
  assert.equal(specimenAt(history, 'drive', 100), 'shaft-B')
  assert.equal(specimenAt(history, 'fan', 9), 'fan-C')
  assert.equal(specimenAt(history, 'fan', 10), null)
})

test('reject double occupancy even outside query time', () => {
  for (const removedAt of [11, null]) {
    assert.throws(() => specimenAt([{ ...old, removedAt }, replacement], 'drive', 0), /Overlapping/)
  }
})

test('gaps remain unknown and malformed intervals fail closed', () => {
  assert.equal(specimenAt([old, { ...replacement, installedAt: 12 }], 'drive', 11), null)
  for (const removedAt of [undefined, 10, 9, 11.5, '12']) {
    assert.throws(() => specimenAt([{ ...replacement, removedAt }], 'drive', 10), TypeError)
  }
})

test('interleaved slot records cannot hide a drive overlap', () => {
  const fan = { slot: 'fan', specimenId: 'fan-C', installedAt: 5, removedAt: null }
  assert.equal(specimenAt([old, fan, replacement], 'drive', 10), 'shaft-B')
  const overlap = [{ ...old, removedAt: 11 }, fan, replacement]
  assert.throws(() => specimenAt(overlap, 'drive', 10), /Overlapping/)
  assert.throws(() => specimenAt(overlap, 'fan', 6), /Overlapping/)
})
