import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { saveProfile } from './profile.mjs'
import { drift } from './drift.mjs'

const identity = { specialist: 'stress', modelPin: 'fixture@1', evaluation: 'frozen-set-1' }
const good = { discipline: 'loads', id: 'spar', confidence: 0.9, outcome: 'correct' }
const bad = { ...good, id: 'skin', outcome: 'wrong' }
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'drift-'))
  t.after(() => rmSync(dir, { recursive: true }))
  function save(window, rows, pin = identity) {
    const path = join(dir, window)
    return { window, path, digest: saveProfile(path, pin, rows) }
  }
  const first = save('first', [good, bad])
  return { save, first, compare: next => drift(identity, 'loads', first, next, ['spar'], 2) }
}

test('a gain elsewhere cannot hide a critical loss at unchanged accuracy', t => {
  const { save, compare } = fixture(t)
  const result = compare(save('second', [{ ...good, id: 'skin' }, { ...bad, id: 'spar' }]))
  assert.equal(result.status, 'critical regression')
  assert.deepEqual(result.regressions, ['spar'])
  assert.deepEqual(result.matched, ['spar', 'skin'])
  assert.equal(compare(save('stable', [bad, good])).status, 'no critical regression')
})

test('sparse, abstained, unrelated and shifted evidence stays inconclusive', t => {
  const { save, compare } = fixture(t)
  const sparse = compare(save('sparse', [{ ...bad, id: 'spar' }, { ...good, id: 'new' }]))
  assert.deepEqual(sparse.regressions, ['spar'])
  assert.equal(sparse.status, 'inconclusive')
  for (const next of [
    save('abstain', [bad, { discipline: 'loads', id: 'spar', outcome: 'abstain' }]),
    save('other', [bad, { ...good, discipline: 'thermal' }]),
    save('shift', [bad, good], { ...identity, evaluation: 'different' }),
    save('model', [bad, good], { ...identity, modelPin: 'fixture@2' })
  ]) {
    assert.equal(compare(next).status, 'inconclusive')
    assert.deepEqual(compare(next).missing, ['spar'])
  }
})

test('missing critical coverage overrides adequate count; reject replay and bad digest', t => {
  const { first, save, compare } = fixture(t)
  const next = save('second', [bad, good])
  assert.equal(drift(identity, 'loads', first, next, ['rib'], 2).status, 'inconclusive')
  assert.throws(() => compare(first), /separate/)
  assert.throws(() => compare({ ...next, digest: 'edited' }), /Changed/)
  assert.throws(() => drift(identity, 'loads', first, next, [], 1), /policy/)
})
