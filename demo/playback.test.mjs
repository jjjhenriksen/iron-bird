import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, mkdtempDisposableSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

test('playback rejects a substituted capture revision before display', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'playback-'))
  const capture = JSON.parse(readFileSync(new URL('./recording.json', import.meta.url)))
  copyFileSync(new URL('./playback.mjs', import.meta.url), join(dir.path, 'playback.mjs'))
  // Matching output alone must not admit the wrong source.
  writeFileSync(join(dir.path, 'run.mjs'), 'process.stdout.write(' + JSON.stringify(capture.stdout) + ')')
  capture.revision = 'a'.repeat(40)
  writeFileSync(join(dir.path, 'recording.json'), JSON.stringify(capture))
  const run = spawnSync(process.execPath, ['playback.mjs', '--check'], { cwd: dir.path, encoding: 'utf8' })
  assert.equal(run.status, 1)
  assert.match(run.stderr, /Unexpected capture revision/)
  assert.equal(run.stdout, '')
})

test('current synthetic CLI matches the reviewed recording', () => {
  const run = spawnSync(process.execPath, ['playback.mjs', '--check'],
    { cwd: new URL('.', import.meta.url), encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
  assert.equal(run.stdout.trimEnd().split('\n').length, 25)
  assert.match(run.stdout, /Observation scope mismatch: revision, specimenId, designRevision, asBuilt/)
})

test('playback rejects unsupported arguments before loading a capture', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'playback-'))
  copyFileSync(new URL('./playback.mjs', import.meta.url), join(dir.path, 'playback.mjs'))
  // No recording or runner: argument errors must take precedence.
  for (const args of [['--check', 'absent.json'], ['--check', '--check'], ['--unknown'], ['file', '--check']]) {
    const run = spawnSync(process.execPath, ['playback.mjs', ...args], { cwd: dir.path, encoding: 'utf8' })
    assert.equal(run.status, 1)
    assert.equal(run.stdout, '')
    assert.equal(run.stderr.trim(), 'Usage: node demo/playback.mjs [--check]')
  }
})

test('review CLIs distinguish help and invalid options from running a case', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'review-help-'))
  const invoke = (file, ...args) => spawnSync(process.execPath,
    [join(import.meta.dirname, file + '.mjs'), ...args],
    { cwd: dir.path, encoding: 'utf8', input: 'challenge\nstop\n', timeout: 5000 })
  for (const [file, option] of Object.entries({
    run: '--jsonl', bridge: 'CR-003', playback: '--check', challenge: '--measurement'
  })) {
    for (const flag of ['--help', '-h']) {
      const help = invoke(file, flag)
      assert.equal(help.status, 0, help.stderr)
      assert.ok(help.stdout.startsWith('Usage: node demo/' + file + '.mjs'))
      assert.ok(help.stdout.includes(option))
      assert.match(help.stdout, /synthetic/i)
      assert.doesNotMatch(help.stdout, /Type "|r1 finding|SQLite replay\./)
      assert.equal(help.stderr, '')
    }
    for (const args of [['--live'], ['--help', option], [option, option]]) {
      const invalid = invoke(file, ...args)
      assert.equal(invalid.status, 1, file + ' ' + args)
      assert.equal(invalid.stdout, '')
      assert.match(invalid.stderr, /Usage:/)
    }
  }
  for (const args of [['--record', '--help'], ['--record', 'history', '-h'], ['--reopen', '--help', 'pin']]) {
    const bad = invoke('challenge', ...args)
    assert.equal(bad.status, 1)
    assert.equal(bad.stdout, '')
    assert.match(bad.stderr, /Usage:/)
  }
  assert.deepEqual(readdirSync(dir.path), [])
})
