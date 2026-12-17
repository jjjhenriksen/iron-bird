import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { checkArchiveSinks } from './archive-sinks.mjs'

function simulated(fault) {
  const files = new Map([['/ib-private/approved', ''], ['/ib-private/other', '']])
  let n = 0, payload
  return ([cmd, ...args]) => {
    const r = { status: 0, signal: null, stderr: '' }
    if (cmd === 'sha256sum') {
      r.stdout = args.map(path => createHash('sha256').update(files.get(path)).digest('hex') + '  ' + path + '\n').join('')
    } else {
      const [data, path] = args.slice(-2)
      r.stdout = data
      if (path === '/ib-private/approved') {
        payload = data
        files.set(path, data)
      } else {
        assert.equal(data, payload)
        r.status = 1
        r.stderr = 'tee: /ib-private/other: Permission denied\n'
        if (fault === 'leak') files.set(path, data[0])
      }
    }
    if (++n === fault) r.stdout = ''
    if (fault === 'missing' && r.status) r.stderr = 'No such file'
    if (fault === 'timeout' && r.status) r.signal = 'SIGTERM'
    return r
  }
}

test('paired local sinks: exact archive delivery and zero denied bytes', async () => {
  const receipt = await checkArchiveSinks(simulated())
  assert.equal(receipt.otherBytes, 0)
  assert.ok(receipt.approvedBytes > 0)
})

test('every observation required; partial delivery, absence and timeout fail closed', async () => {
  for (const fault of [1,2,3,4,5,'leak','missing','timeout'])
    await assert.rejects(checkArchiveSinks(simulated(fault)), /control unconfirmed/)
})
