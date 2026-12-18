import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('private archive runs alone in an empty skill profile', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'uncertainty-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const [pack] = JSON.parse(execFileSync('npm', ['pack', '--offline', '--json', '--ignore-scripts',
    '--pack-destination', cwd], { cwd: import.meta.dirname, encoding: 'utf8' }))
  assert.equal(pack.filename, 'iron-bird-uncertainty-0.1.0.tgz')
  const name = 'iron-bird-uncertainty'
  const dir = join(cwd, 'skills', name)
  mkdirSync(dir, { recursive: true })
  execFileSync('tar', ['-xzf', pack.filename, '--strip-components=1', '-C', dir], { cwd })
  assert.deepEqual(readdirSync(dir).sort(), ['SKILL.md', 'method.test.mjs', 'package.json', 'run.mjs'])
  assert.equal(JSON.parse(readFileSync(join(dir, 'package.json'))).private, true)
  const doc = readFileSync(join(dir, 'SKILL.md'), 'utf8')
  assert.ok(doc.startsWith('---\nname: ' + name + '\n'))
  const invoke = (...args) => spawnSync(process.execPath, [join(dir, 'run.mjs'), ...args],
    { cwd, env: { HOME: cwd }, encoding: 'utf8' })
  const run = invoke('10040', '30')
  assert.equal(run.status, 0, run.stderr)
  const row = JSON.parse(run.stdout)
  const example = JSON.parse(doc.split('```json')[1].split('```')[0])
  for (const key of ['schemaVersion', 'projectId', 'revision', 'specimen', 'drawing', 'synthetic',
    'reading', 'expanded', 'interval', 'unit', 'limits', 'result']) assert.deepEqual(row[key], example[key])
  for (const [reading, expected] of [['10040', 'accept'], ['10060', 'inconclusive'], ['10061', 'reject']])
    assert.equal(JSON.parse(invoke(reading, '10').stdout).result, expected)
  for (const args of [['10040'], ['10040', '-1'], ['10040', ''], ['9007199254740991', '1']]) {
    const bad = invoke(...args)
    assert.equal(bad.status, 1)
    assert.equal(bad.stdout, '')
  }
})
