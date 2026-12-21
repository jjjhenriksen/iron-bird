import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempDisposableSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

test('only a pinned blocked replay explains how to start a new recording', () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), 'flight-recovery-'))
  const file = join(temp.path, 'history.json')
  const run = (input, ...args) => spawnSync(process.execPath, ['challenge.mjs', ...args],
    { cwd: import.meta.dirname, input, encoding: 'utf8', timeout: 10000 })
  const saved = run('challenge\nstop\n', '--record', file)
  assert.equal(saved.status, 0, saved.stderr)
  const pin = saved.stdout.match(/retain separately\): ([a-f0-9]{64})/)[1]
  const original = readFileSync(file)
  const wrong = run('', '--reopen', file, '0'.repeat(64))
  assert.equal(wrong.status, 1)
  assert.match(wrong.stderr, /History pin mismatch/)
  assert.doesNotMatch(wrong.stdout, /Reopened handoff|Next:/)
  const replay = run('', '--reopen', file, pin)
  assert.equal(replay.status, 1)
  assert.match(replay.stdout, /handoff: blocked/)
  assert.match(replay.stdout, /Archived correction mismatch/)
  assert.match(replay.stdout, /Next: .*--record NEW_FILE.*fix duration.*rerun/)
  assert.doesNotMatch(replay.stdout, /minutes|passed/)
  assert.deepEqual(readFileSync(file), original)
})
