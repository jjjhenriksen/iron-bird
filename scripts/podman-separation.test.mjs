import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { qualifyPodmanFiles } from './podman-separation.mjs'

const image = 'sha256:' + '1'.repeat(64)
const hash = x => createHash('sha256').update(x).digest('hex')
const ok = stdout => ({ status: 0, signal: null, stdout: stdout ?? '', stderr: '' })

function fixture({ failure = '' } = {}) {
  const trace = []
  let data
  let probes = 0
  const run = args => {
    trace.push(args)
    const [op, seat, bin, path] = args
    if (op === 'info') return ok('4.9.3 true\n')
    if (op === 'image') return ok(image.slice(7) + '\n')
    if (op === 'run' && args.includes('--rm')) data = args.slice(-3)
    if (op === 'exec') {
      const label = seat.at(-1)
      if (bin === 'id') return ok(label === 'a' ? '10001\n' : '10002\n')
      if (path === '/ib-private/input') return ok(hash(failure === 'pin' ? '' : data[0]) + '  ' + path + '\n')
      probes++
      if (failure === 'timeout') return { ...ok(), signal: 'SIGTERM' }
      if (label === path.at(-1) || failure === 'exposed')
        return ok(hash(data[path.endsWith('a') ? 1 : 2]) + '  ' + path + '\n')
      const reason = failure === 'missing' ? 'No such file or directory' : 'Permission denied'
      return { ...ok(), status: 1, stderr: 'sha256sum: ' + path + ': ' + reason + '\n' }
    }
    return ok()
  }
  return { trace, run, probeCount: () => probes }
}

test('two isolated private seats share one pin and bracket both peer denials', async () => {
  const { trace, run } = fixture()
  const result = await qualifyPodmanFiles(image, run)
  assert.equal(result.liveCheckride, 'not-run')
  assert.equal(result.ownReads, 4)
  assert.equal(result.peerDenials, 2)
  const seats = trace.filter(a => a[0] === 'run' && a.includes('--detach'))
  assert.equal(seats.length, 2)
  assert.notEqual(seats[0][3], seats[1][3])
  for (const cmd of seats) {
    for (const flag of ['--pull=never', '--network=none', '--read-only', '--cap-drop=ALL'])
      assert.ok(cmd.includes(flag))
    assert.match(cmd[cmd.indexOf('--volume') + 1], /:\/ib-private:ro$/)
  }
  assert.deepEqual(trace.filter(a => a[0] === 'exec' && /\/ib-private\/[ab]$/.test(a[3] ?? ''))
    .map(a => a[1].at(-1) + a[3].at(-1)), ['aa', 'bb', 'ab', 'ba', 'aa', 'bb'])
  assert.equal(trace.filter(a => a[0] === 'rm').length, 2)
  assert.equal(trace.at(-1)[1], 'rm')
})

test('pin mismatch, peer visibility, missing file and timeout fail closed and clean up', async () => {
  for (const failure of ['pin', 'exposed', 'missing', 'timeout']) {
    const { trace, run, probeCount } = fixture({ failure })
    await assert.rejects(qualifyPodmanFiles(image, run), /mismatch|not established/)
    assert.equal(trace.at(-1)[0], 'volume')
    assert.equal(trace.at(-1)[1], 'rm')
    if (failure === 'pin') assert.equal(probeCount(), 0)
  }
})

test('a tag cannot substitute for a pinned cached image', async () => {
  await assert.rejects(qualifyPodmanFiles('latest', () => assert.fail()), /cached image ID/)
})
