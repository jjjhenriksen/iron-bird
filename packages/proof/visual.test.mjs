import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { verifyMark } from './visual.mjs'
import { invalidate } from './index.mjs'

function fixture(position = 4) {
  const pixels = new Uint8Array(9)
  pixels[position] = 255
  const image = { id:'frame', revision:2, source:'fixture', author:'bench',
    recordedAt:'2026-12-16T00:00:00.000Z', sha256:createHash('sha256').update(pixels).digest('hex') }
  const contract = { schemaVersion:1, projectId:'alignment', id:'target', revision:1,
    criterion:'center-mark-v1', image }
  const current = { ...contract, contractId:contract.id, contractRevision:1, ...image, pixels }
  delete current.image
  return { contract, current }
}

test('pinned mark passes until superseded; authentic off-center image fails', () => {
  const { contract, current } = fixture()
  const record = JSON.parse(JSON.stringify(verifyMark(contract, current)))
  assert.equal(record.status, 'accepted')
  assert.deepEqual(record.contract.image, contract.image)
  assert.equal(invalidate([record], [{ id:'frame', revision:3 }])[0].status, 'stale')
  assert.equal(record.status, 'accepted')
  const shifted = fixture(5)
  assert.equal(verifyMark(shifted.contract, shifted.current).status, 'rejected')
})

test('numbers, substitutions and mismatched provenance cannot satisfy a visual check', () => {
  const { contract, current } = fixture()
  for (const value of [undefined, 255, { ...current, pixels:undefined },
    ...[{ pixels:fixture(5).current.pixels }, { revision:3 }, { id:'other' }, { projectId:'other' },
      { source:'other' }, { author:'' }, { recordedAt:'later' }, { criterion:'other' },
      { contractId:'other' }, { contractRevision:'1' }].map(patch => ({ ...current, ...patch }))])
    assert.equal(verifyMark(contract, value).status, 'blocked')
  assert.throws(() => verifyMark({ ...contract, criterion:'other' }, current), TypeError)
})
