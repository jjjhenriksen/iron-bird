import test from 'node:test'
import assert from 'node:assert/strict'
import { calibration } from './calibration.mjs'

const predictions = Array.from({ length: 10 }, (_, i) => ({
  id: 'load-' + i, discipline: 'mechanical', confidence: 0.9, outcome: i < 8 ? 'correct' : 'wrong'
}))
const skip = { id: 'span', discipline: 'mechanical', outcome: 'abstain' }

test('eight of ten at 90%: ten-point gap, not eleven predictions', () => {
  const report = calibration([...predictions, skip])
  assert.deepEqual(report, [{
    discipline: 'mechanical', abstentions: 1, abstained: ['span'],
    buckets: [{ confidence: 0.9, n: 10, correct: 8, observed: 0.8, gap: 0.1,
      cases: predictions.map(({ id, outcome }) => ({ id, outcome })) }]
  }])
  assert.deepEqual(report[0].buckets, calibration(predictions)[0].buckets)
})

test('keep disciplines and confidence levels separate, even for abstention-only groups', () => {
  const [mechanical, electrical, software] = calibration([...predictions,
    { ...predictions[0], id: 'joint', confidence: 0.25 },
    { ...predictions[9], id: 'voltage', discipline: 'electrical' },
    { ...skip, discipline: 'software' }])
  assert.deepEqual(mechanical.buckets.map(b => [b.confidence, b.n, b.gap]), [[0.9, 10, 0.1], [0.25, 1, 0.75]])
  assert.equal(electrical.discipline, 'electrical')
  assert.deepEqual(electrical.buckets.map(b => [b.n, b.observed, b.gap]), [[1, 0, 0.9]])
  assert.deepEqual(software, { discipline: 'software', abstentions: 1, abstained: ['span'], buckets: [] })
})

test('do not count duplicate cases, unjudged outcomes or malformed confidence', () => {
  assert.throws(() => calibration([...predictions, predictions[0]]), TypeError)
  assert.throws(() => calibration([{ ...skip, confidence: 0 }]), TypeError)
  for (const patch of [{ discipline: '' }, { id: '' }, { outcome: 'pending' },
    ...[NaN, -0.1, 1.1, '0.9', undefined].map(confidence => ({ confidence }))]) {
    assert.throws(() => calibration([{ ...predictions[0], ...patch }]), TypeError)
  }
})
