import test from 'node:test'
import assert from 'node:assert/strict'
import { seatPolicy, checkSeatFiles } from './seat-files.mjs'

const a = '1'.repeat(64), b = '2'.repeat(64)
function probe(actor, [, path]) {
  return path.endsWith('/' + actor)
    ? { status: 0, stdout: (actor === 'a' ? a : b) + '  ' + path + '\n', stderr: '', signal: null }
    : { status: 1, stdout: '', stderr: 'sha256sum: ' + path + ': Permission denied\n', signal: null }
}

test('separate file grants and simulated bilateral reads', async () => {
  for (const seat of ['a','b'])
    assert.deepEqual(seatPolicy(seat).match(/\/ib-private\/\w+/g), ['/ib-private/' + seat])
  assert.throws(() => seatPolicy('other'))
  assert.deepEqual(await checkSeatFiles(a,b,probe), { ownReads: 4, peerDenials: 2 })
})

test('missing, readable, interrupted or late failures block qualification', async () => {
  for (const [at, change] of [[3,{ stderr: 'No such file' }], [4,{ status: 0 }],
    [3,{ signal: 'SIGTERM' }], [4,{ error: Error() }], [6,{ stdout: '' }]]) {
    let i = 0
    await assert.rejects(checkSeatFiles(a,b,(...args) =>
      ({ ...probe(...args), ...(++i === at ? change : {}) })), /not established/)
  }
})
