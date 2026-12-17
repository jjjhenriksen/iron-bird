import test from 'node:test'
import assert from 'node:assert/strict'
import { loadedDivider } from './divider.mjs'

const spec = { schemaVersion: 1, projectId: 'bench', id: 'divider', revision: 1,
  supplyV: 10, upperOhm: 1000, lowerOhm: 1000, loadOhm: 1000, tolerance: 0 }

test('1 kΩ load pulls 5 V down to 10/3 V with no spread', () => {
  const { nominal, minV, maxV } = loadedDivider(spec)
  assert.equal(nominal.outputV, 10 / 3)
  assert.equal(minV, maxV)
  assert.equal(minV, nominal.outputV)
})

test('independent nodal current balance at all corners and wider enclosure', () => {
  const base = { ...spec, revision: 2, lowerOhm: 2200, loadOhm: 470 }
  const wide = loadedDivider({ ...base, tolerance: 0.1 })
  const narrow = loadedDivider({ ...base, tolerance: 0.01 })
  assert.ok(wide.minV < narrow.minV && wide.maxV > narrow.maxV)
  const refs = []
  for (const a of [900, 1100]) for (const b of [1980, 2420]) for (const c of [423, 517])
    refs.push((10 / a) / (1 / a + 1 / b + 1 / c))
  const values = wide.corners.map(x => x.outputV).sort((a, b) => a - b)
  assert.equal(values.length, 8)
  refs.sort((a, b) => a - b).forEach((v, i) => assert.ok(Math.abs(v - values[i]) < 1e-12))
  assert.equal(wide.minV, values[0])
  assert.equal(wide.maxV, values.at(-1))
})

test('reject shorts, nonpositive supply, unbounded loads and invalid spread', () => {
  for (const change of [{ upperOhm: 0 }, { lowerOhm: -1 }, { supplyV: 0 }, { loadOhm: Infinity },
    { tolerance: 1 }, { tolerance: -0.1 }, { tolerance: NaN }])
    assert.throws(() => loadedDivider({ ...spec, ...change }), /positive DC/)
})
