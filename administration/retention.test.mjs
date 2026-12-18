import test from 'node:test'
import assert from 'node:assert/strict'
import { previewRetention } from './retention.mjs'

const past = { synthetic: true, id: 'old', expiresAt: 9, legalHold: false }

test('only expired and explicitly clear records qualify; preview never changes the inventory', () => {
  const rows = Object.freeze([
    { ...past, payload: 'private' }, { ...past, id: 'now', expiresAt: 10 },
    { ...past, id: 'later', expiresAt: 11 }, { ...past, id: 'held', legalHold: true }
  ].map(Object.freeze))
  const before = structuredClone(rows)
  const expected = { synthetic: true, previewOnly: true, asOf: 10, eligible: ['old', 'now'],
    excluded: { held: 1, unknown: 0, unexpired: 1 } }
  const result = previewRetention(rows, 10)
  assert.deepEqual(result, expected)
  result.eligible.pop()
  assert.deepEqual(previewRetention(rows, 10), expected)
  assert.deepEqual(rows, before)
})

test('unknown holds and malformed expiration cannot authorize removal', () => {
  const rows = [{ synthetic: true, id: 'missing', expiresAt: 9 },
    { ...past, id: 'text', legalHold: 'false' }, { ...past, id: 'null', legalHold: null },
    { ...past, id: 'invalid', expiresAt: NaN }, { ...past, id: 'negative', expiresAt: -1 },
    Object.assign(Object.create({ legalHold: false }), { synthetic: true, id: 'inherited', expiresAt: 0 })]
  const result = previewRetention(rows, 10)
  assert.deepEqual(result.eligible, [])
  assert.equal(result.excluded.unknown, rows.length)
})

test('conflicting identities, non-synthetic rows and invalid clocks reject the preview', () => {
  assert.throws(() => previewRetention([past, { ...past, legalHold: true }], 10))
  assert.throws(() => previewRetention([{ ...past, synthetic: false }], 10))
  for (const time of [undefined, '10', -1, 1.2, Infinity])
    assert.throws(() => previewRetention([past], time))
})

test('inherited identity or synthetic marker cannot admit a record', () => {
  for (const key of ['id', 'synthetic']) {
    const row = Object.assign(Object.create(past), past)
    delete row[key]
    assert.throws(() => previewRetention([row], 10))
  }
})
