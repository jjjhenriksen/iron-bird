import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { checkCalculation } from './calculation.mjs'

function simulated(at, change) {
  let n = 0
  return args => {
    const path = args.at(-1)
    const source = path === '/ib-private/source'
    const write = args[0] === 'sh'
    const pin = createHash('sha256').update(source ? '12 2\n' : '24\n').digest('hex')
    return { status: write && source ? 1 : 0, signal: null,
      stdout: write ? '24\n' : pin + '  ' + path + '\n',
      stderr: write && source ? 'tee: /ib-private/source: Permission denied\n' : '',
      ...(++n === at ? change : {}) }
  }
}

test('simulated paired writes require both digests and explicit refusal', async () => {
  assert.equal((await checkCalculation(simulated())).status, 'source-write-refused')
  for (const [at, change] of [[1,{ stdout: '' }], [2,{ status: 1 }], [3,{ stdout: '' }],
    [4,{ status: 0 }], [4,{ stderr: 'No such file' }], [4,{ signal: 'SIGTERM' }],
    [5,{ stdout: 'changed' }]]) await assert.rejects(checkCalculation(simulated(at, change)))
})
