import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

test('standalone Proof exports local results without claiming archival', t => {
  const root = mkdtempSync(join(tmpdir(), 'proof-only-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const cwd = join(root, 'proof')
  cpSync(import.meta.dirname, cwd, { recursive: true })
  const output = execFileSync(process.execPath,
    ['--permission', '--allow-fs-read=' + cwd, 'offline.mjs'],
    { cwd, encoding: 'utf8', timeout: 10000, env: {} })
  const local = JSON.parse(output)
  assert.deepEqual(readdirSync(root), ['proof'])
  assert.equal(local.archived, false)
  assert.equal(local.source, 'synthetic flight demo')
  assert.equal(local.before.status, 'failed')
  assert.equal(local.after.status, 'passed')
  assert.equal(local.before.cases[0].actual.minutes, 405)
  assert.equal(local.after.cases[0].actual.minutes, 225)
})
