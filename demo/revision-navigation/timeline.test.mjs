import test from 'node:test'
import assert from 'node:assert/strict'
import { timeline } from './timeline.mjs'

test('disclosed replay preserves the disputed reading and the new observation', () => {
  const steps = timeline('complete')
  assert.deepEqual(steps.map(([name]) => name), ['Objection', 'Correction', 'Rerun', 'Replay'])
  assert.match(steps[3][1], /E-182 disputed → claim withdrawn .*E-194 .*194 ms.*No acceptance/)
})

test('no positive fallback for missing reruns or unknown examples', () => {
  for (const [, text] of timeline('missing').slice(2)) {
    assert.match(text, /Not run/)
    assert.doesNotMatch(text, /194/)
  }
  assert.throws(() => timeline('sealed'), /Unknown/)
})
