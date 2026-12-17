import test from 'node:test'
import assert from 'node:assert/strict'
import { heatingThreshold } from './heating.mjs'

const base = { schemaVersion: 1, projectId: 'bench', id: 'step', revision: 1,
  ambientK: 300, initialK: 300, limitK: 310, steadyRiseK: 20, tauS: 10 }
const run = changes => heatingThreshold({ ...base, ...changes })

test('half rise takes 6.93 s; equilibrium and higher have no finite crossing', () => {
  assert.equal(run().seconds.toFixed(2), '6.93')
  for (const limitK of [320, 321]) {
    const result = run({ limitK })
    assert.equal(result.status, 'unreachable')
    assert.equal(result.seconds, null)
  }
})

test('forward midpoint integration brackets crossing from two initial states', () => {
  const dt = 0.001
  const rate = t => (320 - t) / 10
  for (const initialK of [300, 305]) {
    let t = initialK, n = 0
    while (t < 310 && n < 10000) {
      t += dt * rate(t + dt * rate(t) / 2)
      n++
    }
    assert.ok(t >= 310)
    const result = run({ initialK, revision: 2 })
    assert.equal(result.status, 'crossing')
    assert.ok(Math.abs(result.seconds - n * dt) < dt)
  }
})

test('threshold at start takes precedence; unsupported inputs fail', () => {
  for (const initialK of [310, 330]) {
    assert.equal(run({ initialK }).status, 'already-met')
    assert.equal(run({ initialK }).seconds, 0)
  }
  for (const change of [{ initialK: undefined }, { ambientK: -1 }, { steadyRiseK: 0 },
    { limitK: Infinity }, { tauS: 0 }, { tauS: NaN }]) assert.throws(() => run(change), RangeError)
})
