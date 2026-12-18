import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { test } from 'node:test'

test('no profile is created without consent or a verified package; existing profile is refused', t => {
  const root = mkdtempSync(join(tmpdir(), 'iron-bird-day-zero-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const run = (...args) => spawnSync(process.execPath,
    [join(import.meta.dirname, 'day-zero-review.mjs'), ...args], { encoding: 'utf8', env: { PATH: root } })
  const source = join(root, 'packages')
  const pin = execFileSync(process.execPath,
    [join(import.meta.dirname, 'stage-plugins.mjs'), 'stage', source], { encoding: 'utf8' }).trim()
  const profile = join(root, 'fresh')
  const confirm = '--confirm-source-and-capabilities'
  assert.match(run(source, pin, profile).stderr, /Usage:/)
  assert.match(run(source, '0'.repeat(64), profile, confirm).stderr, /pin mismatch/)
  assert.equal(existsSync(profile), false)
  writeFileSync(join(root, 'sentinel'), 'untouched')
  assert.match(run(source, pin, root, confirm).stderr, /EEXIST/)
  assert.equal(existsSync(join(root, 'state')), false)
  writeFileSync(join(source, 'review-board/dist/control-ui/index.js'), 'tampered')
  const refused = run(source, pin, profile, confirm)
  assert.equal(refused.status, 1)
  assert.match(refused.stderr, /pin mismatch/)
  assert.equal(existsSync(profile), false)
})

test('native config refusal stops before activation write', t => {
  const root = mkdtempSync(join(tmpdir(), 'iron-bird-day-zero-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const source = join(root, 'packages')
  const pin = execFileSync(process.execPath,
    [join(import.meta.dirname, 'stage-plugins.mjs'), 'stage', source], { encoding: 'utf8' }).trim()
  const profile = join(root, 'fresh')
  writeFileSync(join(root, 'openclaw'), `#!/bin/sh
printf '%s\\n' "$*" >> "$HOME/invocations"
case "$1:$2" in
  plugins:install) exit 0 ;;
  config:set) exit 1 ;;
esac
`, { mode: 0o700 })
  const result = spawnSync(process.execPath, [join(import.meta.dirname, 'day-zero-review.mjs'),
    source, pin, profile, '--confirm-source-and-capabilities'],
    { env: { ...process.env, PATH: root + ':' + process.env.PATH }, encoding: 'utf8' })
  assert.equal(result.status, 1)
  const calls = readFileSync(join(profile, 'invocations'), 'utf8').trim().split('\n')
  assert.equal(calls.length, 2)
  assert.match(calls[0], /^plugins install .* --no-enable$/)
  assert.match(calls[1], /^config set .* --dry-run$/)
})
