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

function replay(p) {
  const sender = p.unit === row.unit && Math.abs(p.encoded - p.reference) <= row.maxError
    && p.sentMs >= 0 && p.sentMs <= row.guaranteedArrivalMs
  const receiver = p.id === p.receivedId && p.decoded === p.encoded
    && p.receivedMs >= p.sentMs && p.receivedMs <= row.requiredArrivalMs
  return sender && receiver
}

test('boundary sample succeeds without settling timing conflict', () => {
  assert.ok(replay(row.probe))
  assert.ok(row.guaranteedArrivalMs > row.requiredArrivalMs)
  assert.equal(row.status, 'disputed')
})

test('neither sender nor receiver alone suffices', () => {
  for (const edit of [{ receivedMs: 51 }, { receivedId: 6 }, { unit: 'mm' },
    { encoded: 1003, decoded: 1003 }, { decoded: 999 }])
    assert.equal(replay({ ...row.probe, ...edit }), false)
})
