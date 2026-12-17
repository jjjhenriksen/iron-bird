import test from 'node:test'
import assert from 'node:assert/strict'
import cases from './reference.json' with { type: 'json' }

const adapters = {
  beam: ['m', m => input => m.beamDeflection(input).deflectionM],
  divider: ['V', m => input => m.loadedDivider(input).nominal.outputV],
  heating: ['s', m => input => m.heatingThreshold(input).seconds],
  torque: ['N·m', m => input => m.jointTorque(input).minimumMarginNm]
}

function compare(actual, { expected, absolute, unit }) {
  assert.ok(Number.isFinite(actual), 'Blocked: missing finite result')
  assert.ok(Math.abs(actual - expected) <= absolute, 'Outside tolerance in ' + unit)
}

assert.deepEqual(cases.map(c => c.name).sort(), Object.keys(adapters).sort(), 'Blocked: reference set mismatch')
for (const ref of cases) {
  const { name, unit, input } = ref
  test(name + ' reference and ×1000 control', async t => {
    const [required, bind] = adapters[name]
    assert.equal(unit, required)
    const module = await import('./' + name + '.mjs').catch(error => {
      throw Error('Blocked: cannot load ' + name, { cause: error })
    })
    const actual = bind(module)({ schemaVersion: 1, projectId: 'reference', id: name, revision: 1, ...input })
    compare(actual, ref)
    assert.throws(() => compare(actual * 1000, ref), /Outside tolerance/)
    assert.throws(() => compare(undefined, ref), /Blocked/)
    t.diagnostic(actual + ' ' + unit + '; ×1000 rejected')
  })
}
