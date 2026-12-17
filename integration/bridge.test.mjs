import test from 'node:test'
import assert from 'node:assert/strict'
import { collect } from './bridge.mjs'

function board() {
  const sealed = []
  return { sessions: ['a','b'].map(reviewerId => ({ reviewerId, sessionId: reviewerId,
    scope: 'synthetic', revision: 1 })), seal: (...args) => sealed.push(args),
    reveal: () => { assert.equal(sealed.length, 2); return sealed } }
}
const host = ({ reviewerId, revision, pin }) => ({ reviewerId, revision, pin,
  fresh: true, isolated: true, readOnly: true, externalSessionId: 'session-' + reviewerId,
  runId: 'private-' + reviewerId, findings: [{ id: reviewerId, text: 'synthetic', extra: 'private-data' }] })

test('seal before reveal and omit raw host identifiers', async () => {
  const result = await collect(board(), 'sample', host)
  assert.equal(result.receipts.length, 2)
  assert.doesNotMatch(JSON.stringify(result), /private-|session-/)
})
test('reject untrusted or reused receipts', async () => {
  for (const override of [{ revision: '1' }, { pin: 'wrong' }, { readOnly: false },
    { isolated: false }, { fresh: false }, { runId: 'same' }, { externalSessionId: 'same' }]) {
    await assert.rejects(collect(board(), 'sample', req => ({ ...host(req), ...override })), /receipt/)
  }
})

test('require explicit host data before sealing any incomplete receipt', async () => {
  for (const key of Object.keys(host({}))) {
    for (const mode of ['missing', 'inherited', 'accessor']) {
      const b = board()
      let sealed = false
      b.seal = () => { sealed = true }
      await assert.rejects(collect(b, 'sample', req => {
        const receipt = host(req)
        const value = receipt[key]
        delete receipt[key]
        if (mode === 'inherited') Object.setPrototypeOf(receipt, { [key]: value })
        if (mode === 'accessor') Object.defineProperty(receipt, key, { get: () => value })
        return receipt
      }), /receipt/, mode + ': ' + key)
      assert.equal(sealed, false)
    }
  }
})
