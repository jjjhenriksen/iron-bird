import test from 'node:test'
import assert from 'node:assert/strict'
import { measureInputs } from './model-input.mjs'

function sample() {
  const markers = { A: 'a'.repeat(32), B: 'b'.repeat(32) }
  const pin = { checkrideId: 'ride', revision: 'B' }
  const attempts = ['A','B','B','A','B'].map((seat, i) =>
    ({ seat, attemptId: String(i), control: i >= 3 }))
  const inputs = attempts.map(({ seat, attemptId, control }) => ({
    ...pin, seat, attemptId, complete: true, sealed: false, boundary: 'model-input',
    text: control ? markers.A + markers.B : markers[seat]
  }))
  return { ...pin, markers, attempts, inputs }
}

test('counts retries but not deliberate exposure controls; no prompt data leaves the tap', () => {
  const data = sample()
  data.inputs.reverse()
  assert.deepEqual(measureInputs(data), { status: 'observed', counts: {
    A: { attempts: 1, exposures: 0, controls: 1 }, B: { attempts: 2, exposures: 0, controls: 1 }
  } })
  for (const seat of ['A','B']) {
    const trial = sample()
    const peer = seat === 'A' ? 'B' : 'A'
    trial.inputs.find(row => row.seat === seat).text += trial.markers[peer].repeat(2)
    const result = measureInputs(trial)
    assert.equal(result.status, 'exposed')
    assert.equal(result.counts[seat].exposures, 1)
    assert.equal(result.counts[peer].exposures, 0)
  }
})

test('missing observations, failed positives, duplicates and scope changes cannot report zero', () => {
  assert.deepEqual(measureInputs(null), { status: 'blocked' })
  for (const mutate of [
    d => d.inputs.splice(2, 1), d => d.inputs[2] = d.inputs[1],
    d => d.inputs[0].text = d.markers.B, d => d.inputs[3].text = d.markers.A,
    d => d.inputs[4].text = d.markers.B, d => d.markers.A = d.markers.B,
    ...[{ complete: false }, { sealed: true }, { revision: 'C' }, { checkrideId: 'old' },
      { boundary: 'reply' }, { seat: 'B' }].map(change => d => Object.assign(d.inputs[0], change))
  ]) {
    const data = sample()
    mutate(data)
    assert.deepEqual(measureInputs(data), { status: 'blocked' })
  }
})
