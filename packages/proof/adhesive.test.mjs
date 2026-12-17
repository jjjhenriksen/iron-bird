import test from 'node:test'
import assert from 'node:assert/strict'
import { adhesiveDemo } from './adhesive.mjs'
import { invalidate } from './records.mjs'

test('#187 retain A history without transferring its conclusions to B', () => {
  const { history, review } = JSON.parse(JSON.stringify(adhesiveDemo()))
  assert.equal(review.build, 'B')
  assert.equal(review.status, undefined)
  assert.equal(review.verdict, undefined)
  const load = history.find(item => item.id === 'load')
  assert.match(load.reason, /20 kg.*60 s/)
  assert.deepEqual(load.dependencies[0], { id: 'adhesive', revision: 'glue-1' })
  assert.equal(review.substitution.revision, 'glue-2')
  const stale = review.reliance.filter(item => item.status === 'stale')
  assert.deepEqual(stale.map(item => item.id).sort(), ['cost', 'load', 'mass', 'mitigation'])
  for (const item of stale) {
    const original = history.find(entry => entry.id === item.id)
    assert.equal(original.status, 'accepted')
    assert.equal(original.scope, 'specimen A')
    assert.equal(item.previousStatus, original.status)
    assert.equal(item.previousReason, original.reason)
    assert.deepEqual(item.changes, [review.substitution])
  }
})

test('#187 request supervised evidence and reassess dependent totals, not a rerun', () => {
  const { review } = adhesiveDemo()
  const requests = Object.fromEntries(review.requests.map(item => [item.check, item.action]))
  assert.equal(review.requests.length, 4)
  assert.ok(review.requests.every(item => item.status === 'requested'))
  assert.match(requests.load, /supervised load/)
  assert.match(requests.mitigation, /Reopen.*supervised.*joint/)
  assert.match(requests.mass, /Reweigh.*adhesive/)
  assert.match(requests.cost, /Recalculate.*price/)
})

test('#187 preserve in-date calibration and invalidate nothing for unchanged glue', () => {
  const { history, review } = adhesiveDemo()
  const calibration = history.find(item => item.id === 'calibration')
  assert.equal(calibration.status, 'accepted')
  assert.ok(calibration.recordedAt <= review.asOf && review.asOf < calibration.validUntil)
  assert.deepEqual(review.reliance.find(item => item.id === 'calibration'), calibration)
  assert.deepEqual(invalidate(history, [{ ...review.substitution, revision: 'glue-1' }]), history)
})
