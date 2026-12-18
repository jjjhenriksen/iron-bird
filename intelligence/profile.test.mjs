import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, appendFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { saveProfile, restoreRating } from './profile.mjs'

const pin = { specialist: 'reviewer-v1', modelPin: 'fixture@1', evaluation: 'set-1' }
const rows = [
  { id: 'a', discipline: 'power', confidence: 0.8, outcome: 'correct' },
  { id: 'b', discipline: 'power', confidence: 0.8, outcome: 'correct' },
  { id: 'c', discipline: 'power', confidence: 0.6, outcome: 'wrong' },
  { id: 'd', discipline: 'power', outcome: 'abstain' },
  { id: 'e', discipline: 'thermal', outcome: 'abstain' }
]
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'profile-'))
  t.after(() => rmSync(dir, { recursive: true }))
  return join(dir, 'profile.json')
}

test('reopen exact evidence and weight predictions, not bins', t => {
  const path = fixture(t)
  const hash = saveProfile(path, pin, rows)
  const result = restoreRating(path, hash, pin, 'power')
  assert.equal(result.modelPin, pin.modelPin)
  assert.equal(result.n, 3)
  assert.equal(result.accuracy, 2 / 3)
  assert.deepEqual(result.evidence.abstained, ['d'])
  assert.equal(restoreRating(path, hash, pin, 'thermal'), null)
  for (const key of Object.keys(pin))
    assert.equal(restoreRating(path, hash, { ...pin, [key]: 'changed' }, 'power'), null)
})

test('invalid inputs, overwrite and edited file cannot yield a new rating', t => {
  const path = fixture(t)
  assert.throws(() => saveProfile(path, pin, [...rows, rows[0]]), /unique/)
  const hash = saveProfile(path, pin, rows)
  assert.throws(() => saveProfile(path, pin, []), { code: 'EEXIST' })
  appendFileSync(path, ' ')
  assert.throws(() => restoreRating(path, hash, pin, 'power'), /Changed/)
})
