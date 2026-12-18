import test from 'node:test'
import assert from 'node:assert/strict'
import { readingFor } from './reading.mjs'
import { resolveNavigation } from './navigation.mjs'

const a = { projectId: 'retry-bench', revision: 'A1' }
const read = (view, records = [a]) => readingFor(resolveNavigation(
  '?project=retry-bench&revision=A1&view=' + view, records))

test('Proof and Black Box explain the same stale reading', () => {
  const proof = read('proof')
  assert.deepEqual(read('replay'), proof)
  assert.match(proof.details, /A1.*Uncertainty not reported.*Stale: runner changed/)
})

test('no reading for ambiguous, missing, unrelated or sealed views', () => {
  for (const records of [[], [a, a]]) assert.equal(read('proof', records), null)
  for (const record of [{ ...a, revision: 'A2' }, { ...a, projectId: 'other' }])
    assert.equal(readingFor({ record, view: 'replay' }), null)
  assert.equal(read('checkride'), null)
})
