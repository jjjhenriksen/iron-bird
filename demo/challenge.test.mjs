import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

function play(input) {
  return execFileSync(process.execPath, ['challenge.mjs'], {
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
