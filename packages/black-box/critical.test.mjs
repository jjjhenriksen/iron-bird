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

test('all paired outcomes identify exactly the two new critical false passes', () => {
  const rows = []
  const outcomes = ['pass', 'fail', 'abstain']
  for (const critical of [true, false]) {
    for (const expected of ['pass', 'fail']) {
      for (const baseline of outcomes) {
        for (const candidate of outcomes) {
          const id = [critical, expected, baseline, candidate].join(':')
          rows.push({ id, slice: baseline, critical, expected, baseline, candidate })
        }
      }
    }
  }
  assert.deepEqual(criticalRegressions(rows), {
    total: 36, baselineCorrect: 12, candidateCorrect: 12, blocked: true,
    regressions: [
      { id: 'true:fail:fail:pass', slice: 'fail' },
      { id: 'true:fail:abstain:pass', slice: 'abstain' }
    ]
  })
})
