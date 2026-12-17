import test from 'node:test'
import assert from 'node:assert/strict'
import { selectBundle } from './bundle.mjs'

const proof = { id:'proof', version:'1.0.0' }
const history = { id:'black-box', version:'1.1.0' }
const select = pins => selectBundle(JSON.stringify(pins))

test('select only requested compatible pins without adding authority', () => {
  assert.deepEqual(select([proof, history]), [proof, history])
  assert.deepEqual(select([history]), [history])
  assert.throws(() => select([proof, { ...history, grants:['write'] }]), /Only id/)
  assert.throws(() => select({ pins:[proof], grants:['write'] }), /Select components/)
})

test('reject the whole selection on an incompatible, unknown or repeated pin', () => {
  for (const version of ['2.0.0', '1.1.1', '*', 1, null])
    assert.throws(() => select([proof, { ...history, version }]), /Unsupported/)
  assert.throws(() => select([{ ...proof, id:'other' }]), /Unsupported/)
  assert.throws(() => select([proof, proof]), /Duplicate/)
  assert.throws(() => select([]), /Select components/)
})
