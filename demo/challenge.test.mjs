import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

function play(input, ...args) {
  return execFileSync(process.execPath, ['challenge.mjs', ...args], {
    cwd: import.meta.dirname, input, encoding: 'utf8', timeout: 10000
  })
}

test('challenge preserves dissent and separates the two findings before a directed rerun', () => {
  const log = play('challenge\nfix duration\nrerun\n')
  assert.match(log, /Injected finding: Remove \+1 day.*overturned Keep \+1 day.*dissent .*UTC.*upheld .*405\/225/s)
  assert.match(log, /Direction: fix duration.*r1 evidence: stale.*r2: Not run.*r2 Proof: passed/s)
  assert.match(log, /A 225 minutes .*offset: 1\nB 225 minutes .*offset: 0/)
})

test('early commands cannot substitute for challenge or direction', () => {
  for (const input of ['fix duration\nrerun\nstop\n', 'challenge\nrerun\nstop\nfix duration\nrerun\n']) {
    const log = play(input)
    assert.match(log, /No change.*Stopped/s)
    assert.doesNotMatch(log, /Direction:|r2 Proof:|passed/)
  }
})

test('direction alone leaves revision two untested at EOF', () => {
  const log = play('challenge\nfix duration\n')
  assert.match(log, /r1 evidence: stale.*Stopped. r2 rerun: Not run/s)
  assert.doesNotMatch(log, /r2 Proof:|passed/)
})

const measure = input => play(input, '--measurement')

test('sealed counts only; neither early challenge nor early removal advances the review', () => {
  const sealed = measure('challenge\nremove\nstop\nreveal\n')
  assert.match(sealed, /sealed reports: 2.*No change.*Stopped/s)
  assert.doesNotMatch(sealed, /S1|bore|reading|finding|dissent|Proof|accepted/i)
  const revealed = measure('reveal\nremove\nrerun\nstop\n')
  assert.match(revealed, /finding: The repeat reading.*dissent: The first interval.*No change/s)
  assert.doesNotMatch(revealed, /Proof:|Black Box replay/)
})

test('restoration recovers support but not the original history', () => {
  const log = measure('reveal\nchallenge\nremove\nrerun\nrestore\nrerun\n')
  assert.match(log, /original Proof: accepted 10.02–10.04 mm.*removed Proof: blocked no reading.*restored Proof: accepted 10.02–10.04 mm/s)
  assert.equal(log.match(/Control S1\/B: 10.01–10.07 mm \| inconclusive \| acceptance unsupported/g)?.length, 3)
  assert.deepEqual(log.split('\n').filter(line => line.startsWith('Black Box replay:')).slice(-3), [
    'Black Box replay: original upheld | active citations: 1 | events: 5',
    'Black Box replay: removed blocked | active citations: 0 | events: 6',
    'Black Box replay: restored upheld | active citations: 1 | events: 8'
  ])
})

test('stop and EOF cannot turn a requested change into a completed rerun', () => {
  const start = 'reveal\nchallenge\nremove\n'
  const stopped = measure(start + 'stop\nrerun\n')
  assert.match(stopped, /Requested: remove .*Not run.*Stopped/s)
  assert.doesNotMatch(stopped, /removed Proof:/)
  const pending = measure(start + 'rerun\nrestore\n')
  assert.match(pending, /removed Proof: blocked.*Requested: restore .*Not run.*Stopped/s)
  assert.doesNotMatch(pending, /restored Proof:|replay: restored/)
})
