import test from 'node:test'
import assert from 'node:assert/strict'
import { jointTorque } from './torque.mjs'

const base = { schemaVersion: 1, projectId: 'bench', id: 'arm', revision: 1,
  weightN: 10, limitNm: 1.5, poses: [
    { name: 'inline', xM: 0, yM: -0.2 }, { name: 'extended', xM: 0.2, yM: 0 }
  ] }

test('only extended pose exceeds 1.5 N·m; equality at 2 is permitted', () => {
  const report = jointTorque(base)
  assert.deepEqual(report.results.map(p => [p.demandNm, p.exceeds]), [[0, false], [2, true]])
  assert.equal(report.minimumMarginNm, -0.5)
  const atLimit = jointTorque({ ...base, revision: 2, limitNm: 2 })
  assert.equal(atLimit.minimumMarginNm, 0)
  assert.equal(atLimit.results[1].exceeds, false)
})

test('oblique poses on either side agree with polar moment calculation', () => {
  const poses = [-0.3, 0.3].map(xM => ({ name: String(xM), xM, yM: -0.4 }))
  const reference = 10 * 0.5 * Math.sin(Math.atan2(3, 4))
  for (const pose of jointTorque({ ...base, poses }).results) {
    assert.ok(Math.abs(pose.demandNm - reference) < 1e-12)
    assert.equal(pose.exceeds, true)
  }
})

test('reject empty, repeated or incomplete poses and invalid ratings', () => {
  for (const change of [{ poses: [] }, { poses: [...base.poses, ...base.poses] },
    { poses: [{ name: 'bad', xM: 1 }] }, { weightN: -1 }, { limitNm: Infinity }])
    assert.throws(() => jointTorque({ ...base, ...change }))
})
