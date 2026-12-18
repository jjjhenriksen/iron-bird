import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openBlackBox } from '../packages/black-box/index.mjs'

const root = new URL('../packages/black-box/', import.meta.url)
const digest = event => createHash('sha256').update(JSON.stringify(event)).digest('hex')

function directory(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'ib-restore-')))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

function restore(t, source, archive) {
  const cwd = directory(t)
  for (const file of ['index.mjs', 'providers.mjs', 'promotion.mjs']) {
    copyFileSync(new URL(file, root), join(cwd, file))
  }
  const child = spawnSync(process.execPath, [
    '--permission', '--allow-fs-read=' + cwd, '--allow-fs-write=' + cwd,
    '--input-type=module', '-e', `
      import assert from 'node:assert/strict'
      import { readFileSync } from 'node:fs'
      import { openBlackBox } from './index.mjs'
      for (const path of process.argv.slice(1)) {
        assert.throws(() => readFileSync(path), { code: 'ERR_ACCESS_DENIED' })
      }
      const box = openBlackBox()
      assert.deepEqual(box.replay('bench'), [])
      let rejected = false
      try { box.importJSON(readFileSync(0, 'utf8')) }
      catch (error) {
        assert.equal(error.message, 'Invalid disposition or evidence links')
        rejected = true
      } finally { box.close() }
      const reopened = openBlackBox()
      console.log(JSON.stringify({ rejected, rows: reopened.replay('bench') }))
      reopened.close()
    `, source, fileURLToPath(new URL('index.mjs', root))
  ], { cwd, env: {}, input: archive, encoding: 'utf8', timeout: 10000 })
  assert.ifError(child.error)
  assert.equal(child.status, 0, child.stderr)
  return JSON.parse(child.stdout)
}

test('portable Black Box replay preserves evidence, decision and dissent without the source', t => {
  const path = join(directory(t), 'source.sqlite')
  const box = openBlackBox({ path })
  const append = (type, payload) => box.append({
    schemaVersion: 1, projectId: 'bench', revision: 1, id: type, type,
    actor: 'tester', source: 'synthetic', timestamp: '2026-12-17T12:00:00Z', payload
  })
  const link = { findingId: 'finding' }
  let archive, expected
  try {
    append('finding', { text: 'Retry not tested', injected: false })
    append('evidence', { ...link, text: 'Normal path only: 182 ms' })
    append('dissent', { ...link, text: 'Retry is outside this scope' })
    append('disposition', { ...link, text: 'Coverage gap', outcome: 'upheld', evidenceIds: ['evidence'] })
    append('decision', { text: 'Hold', rationale: 'Retry unknown', alternatives: ['Narrow scope'] })
    expected = box.replay('bench').map(digest)
    archive = box.exportJSON('bench')
  } finally { box.close() }

  const intact = restore(t, path, archive)
  assert.equal(intact.rejected, false)
  assert.deepEqual(intact.rows.map(digest), expected)

  const rows = JSON.parse(archive)
  const incomplete = JSON.stringify(rows.filter(row => row.type !== 'evidence'))
  assert.deepEqual(restore(t, path, incomplete), { rejected: true, rows: [] })

  rows.find(row => row.type === 'dissent').payload.text = 'Changed objection'
  const changed = restore(t, path, JSON.stringify(rows))
  assert.equal(changed.rejected, false)
  assert.notDeepEqual(changed.rows.map(digest), expected)
})
