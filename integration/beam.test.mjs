import test from 'node:test'
import assert from 'node:assert/strict'
import { beamDeflection } from './beam.mjs'

const beam = { schemaVersion: 1, projectId: 'bench', id: 'beam', revision: 1,
  support: 'simply-supported', loading: 'central-point', model: 'linear-elastic-constant-EI',
  loadN: 48, spanM: 1, rigidityNm2: 1000, limitM: 0.001 }

test('1 mm meets an inclusive 1 mm limit but exceeds 0.99 mm', () => {
  const result = beamDeflection(beam)
  assert.equal(result.deflectionM, 0.001)
  assert.equal(result.withinServiceLimit, true)
  assert.equal(result.sheet.results.at(-1).unit, 'm')
  const tighter = beamDeflection({ ...beam, revision: 2, limitM: 0.00099 })
  assert.equal(tighter.sheet.revision, 2)
  assert.equal(tighter.withinServiceLimit, false)
})

test('virtual work: integrate real and unit moment products on each half', () => {
  for (const spec of [beam, { ...beam, loadN: 73, spanM: 2.4, rigidityNm2: 8000 }]) {
    const { loadN, spanM, rigidityNm2 } = spec
    const work = x => {
      const arm = Math.min(x, spanM - x)
      return (loadN / 2 * arm) * (arm / 2) / rigidityNm2
    }
    // Simpson integration is exact for each quadratic segment.
    const half = spanM / 2
    const expected = [0, half].reduce((sum, x) =>
      sum + half / 6 * (work(x) + 4 * work(x + half / 2) + work(x + half)), 0)
    assert.ok(Math.abs(beamDeflection(spec).deflectionM / expected - 1) < 1e-12)
  }
})

test('reject other restraints, load cases, models and invalid quantities', () => {
  for (const change of [{ support: 'fixed' }, { loading: 'distributed' }, { model: 'plastic' },
    { loadN: -1 }, { spanM: 0 }, { rigidityNm2: Infinity }, { limitM: '1' }, { spanM: 1e-200 }])
    assert.throws(() => beamDeflection({ ...beam, ...change }))
})
