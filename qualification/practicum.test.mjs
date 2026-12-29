import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempDisposableSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cards, rehearse } from './practicum.mjs'

const ids = ['overnight', 'inspection', 'revision', 'separation', 'interruption', 'recall', 'classrooms', 'escalation']

function cli(cwd, ...args) {
  const child = spawnSync(process.execPath, [join(import.meta.dirname, 'practicum.mjs'), ...args],
    { cwd, env: { TMPDIR: cwd, TMP: cwd, TEMP: cwd }, timeout: 60000, encoding: 'utf8' })
  assert.ifError(child.error)
  assert.deepEqual(readdirSync(cwd), [])
  return child
}

test('Kestrel Works: two clean rehearsals yield the same eight bounded observations', () => {
  function run() {
    using dir = mkdtempDisposableSync(join(tmpdir(), 'ib-empty-'))
    const child = cli(dir.path, '--json')
    assert.equal(child.status, 0, child.stdout + child.stderr)
    assert.doesNotMatch(child.stdout, /editToken|sessionId|[a-f0-9]{64}/)
    assert.ok(!child.stdout.includes(dir.path))
    const report = JSON.parse(child.stdout)
    assert.equal(report.data, 'synthetic')
    assert.equal(report.live, 'not run')
    assert.deepEqual(report.local, { passed: 8, total: 8 })
    assert.deepEqual(report.results.map(r => r.id), ids)
    for (const r of report.results) {
      for (const field of ['role', 'basis', 'setup', 'ask', 'fault', 'recovery', 'host'])
        assert.ok(r[field].trim())
      assert.equal(r.live, 'not run')
      assert.equal(r.local, 'passed')
      assert.deepEqual(r.observed, r.expected)
    }
    assert.equal(report.results.find(r => r.id === 'separation').observed.isolationEvidence, 'unattested')
    assert.equal(report.results.find(r => r.id === 'recall').observed.latestInspection, null)
    return report
  }
  assert.deepEqual(run(), run())
})

test('missing, skipped, thrown and wrong results fail independently without echoing payloads', () => {
  const checks = Object.fromEntries(cards.map(c => [c.id, () => structuredClone(c.expected)]))
  delete checks.overnight
  checks.inspection = () => ({ skipped: true })
  checks.revision = () => { throw Error('PRIVATE-MARKER') }
  checks.separation = () => undefined
  checks.recall = () => ({ ...cards.find(c => c.id === 'recall').expected, latestInspection: 'PRIVATE-MARKER' })
  const report = rehearse(checks)
  assert.equal(report.live, 'not run')
  assert.deepEqual(report.local, { passed: 3, total: 8 })
  assert.deepEqual(report.results.filter(r => r.local === 'failed').map(r => r.id),
    ['overnight', 'inspection', 'revision', 'separation', 'recall'])
  assert.doesNotMatch(JSON.stringify(report), /PRIVATE-MARKER/)
})

test('help and unsupported options never start the drill', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'ib-help-'))
  for (const args of [['--help'], ['-h'], ['--live'], ['--json', '--help']]) {
    const child = cli(dir.path, ...args)
    assert.equal(child.status, args.length === 1 && args[0] !== '--live' ? 0 : 2)
    assert.match(child.stdout + child.stderr, /^Usage:/)
    assert.doesNotMatch(child.stdout + child.stderr, /Kestrel Works|passed/)
  }
})
