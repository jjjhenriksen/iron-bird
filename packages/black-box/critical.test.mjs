import test from 'node:test'
import assert from 'node:assert/strict'
import { criticalRegressions } from './critical.mjs'

const risk = { id: 'load', slice: 'structure', critical: true, expected: 'fail',
  baseline: 'fail', candidate: 'pass' }
const fix = { ...risk, id: 'stress', baseline: 'pass', candidate: 'fail' }

test('global gain and offsetting fix in the same slice cannot hide a new false pass', () => {
  const routine = { ...fix, id: 'date', slice: 'labels', critical: false }
  assert.deepEqual(criticalRegressions([risk, fix, routine]), {
    total: 3, baselineCorrect: 1, candidateCorrect: 2, blocked: true,
    regressions: [{ id: 'load', slice: 'structure' }]
  })
})

test('abstention to false pass blocks; old errors and valid passes are not new false passes', () => {
  assert.equal(criticalRegressions([{ ...risk, baseline: 'abstain' }]).blocked, true)
  for (const patch of [{ baseline: 'pass' }, { expected: 'pass' }, { critical: false }]) {
    assert.equal(criticalRegressions([{ ...risk, ...patch }]).blocked, false)
  }
})

test('no clean comparison on missing or ambiguous pairs', () => {
  for (const rows of [[], [risk, risk], [{ ...risk, baseline: undefined }], [{ ...risk, slice: '' }]]) {
    assert.throws(() => criticalRegressions(rows), TypeError)
  }
})
