import test from 'node:test'
import assert from 'node:assert/strict'
import { checkInterface, isCurrentInterface } from './interface-compatibility.mjs'

const base = { schemaVersion: 1, projectId: 'synthetic', revision: 1, connector: 'J1', min: 0 }
const out = { ...base, id: 'sensor', direction: 'output', max: 3300, unit: 'mV' }
const input = { ...base, id: 'reader', direction: 'input', max: 3.3, unit: 'V' }

test('inclusive containment in either unit, not just overlap or connector match', () => {
  assert.equal(checkInterface(out, input).status, 'compatible')
  const excess = checkInterface({ ...out, max: 5, unit: 'V' }, input)
  assert.equal(excess.status, 'incompatible')
  assert.deepEqual(excess.violations, ['above maximum'])
  assert.deepEqual(checkInterface({ ...out, min: -1 }, input).violations, ['below minimum'])
  assert.equal(checkInterface({ ...out, max: 1.001, unit: 'V' },
    { ...input, max: 1001, unit: 'mV' }).status, 'compatible')
  assert.equal(checkInterface({ ...out, min: -1e-9, max: 3300.0000000000005 }, input)
    .violations.length, 2)
})

test('unknown units never give a verdict, even when identical', () => {
  const unknown = { ...out, unit: 'x' }
  assert.equal(checkInterface(unknown, input).status, 'unresolved')
  assert.equal(checkInterface(out, { ...input, unit: null }).status, 'unresolved')
  assert.equal(checkInterface(unknown, { ...input, unit: 'x' }).status, 'unresolved')
})

test('replay checks both pins, declarations and verdict', () => {
  const output = { ...out }
  const saved = JSON.parse(JSON.stringify(checkInterface(output, input)))
  output.revision++
  assert.ok(isCurrentInterface(saved, out, input))
  assert.ok(!isCurrentInterface(saved, output, input))
  assert.ok(!isCurrentInterface(saved, out, { ...input, revision: 2 }))
  assert.ok(!isCurrentInterface(saved, out, { ...input, max: 4 }))
  assert.ok(!isCurrentInterface({ ...saved, status: 'incompatible' }, out, input))
})

test('reject malformed ranges, reversed roles and unrelated ports', () => {
  for (const patch of [{ min: 3301 }, { max: Infinity }, { max: '5' }, { revision: 0 },
    { projectId: 'other' }, { id: input.id }, { direction: 'input' }])
    assert.throws(() => checkInterface({ ...out, ...patch }, input), TypeError)
})
