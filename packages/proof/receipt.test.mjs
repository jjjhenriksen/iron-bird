import test from 'node:test'
import assert from 'node:assert/strict'
import { flightContract, invalidate } from './index.mjs'
import { verifyFlightReceipt } from './receipt.mjs'

const contract = flightContract('fixture', 2)
const review = { authorized:true, runner:'bench', implementer:'builder', runId:'second', sha256:'a'.repeat(64) }
const receipt = { contract:structuredClone(contract), runner:'bench', runId:'second',
  implementation:{ id:'flight-implementation', revision:2, sha256:review.sha256 },
  outputs:[{ id:'A', minutes:225, days:1 }, { id:'B', minutes:225, days:0 }] }

test('recompute rather than trust a reported verdict; preserve the run on invalidation', () => {
  const checked = JSON.parse(JSON.stringify(verifyFlightReceipt(contract, review, receipt)))
  assert.equal(checked.status, 'passed')
  assert.deepEqual(checked.run.implementation, receipt.implementation)
  const [stale] = invalidate([checked], [{ id:'flight-implementation', revision:3 }])
  assert.equal(stale.status, 'stale')
  assert.deepEqual(stale.run, checked.run)
  const wrong = structuredClone(receipt)
  wrong.status = 'passed'
  wrong.outputs[0].minutes = 405
  assert.equal(verifyFlightReceipt(contract, review, wrong).status, 'failed')
})

test('block replay, incomplete results and missing authority', () => {
  for (const patch of [{ authorized:'true' }, { authorized:undefined }, { runner:'builder' },
    { runId:'third' }, { sha256:'b'.repeat(64) }])
    assert.equal(verifyFlightReceipt(contract, { ...review, ...patch }, receipt).status, 'blocked')
  assert.equal(verifyFlightReceipt(contract, { ...review, implementer:'bench' }, receipt).status, 'blocked')
  assert.equal(verifyFlightReceipt(flightContract('fixture', 3), review, receipt).status, 'blocked')
  for (const patch of [{ contract:{ ...contract, rule:'changed' } },
    { implementation:{ ...receipt.implementation, revision:1 } },
    { outputs:[] }, { outputs:[receipt.outputs[0], receipt.outputs[0]] }])
    assert.equal(verifyFlightReceipt(contract, review, { ...receipt, ...patch }).status, 'blocked')
})
