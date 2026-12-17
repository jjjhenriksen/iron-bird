import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sqliteProvider } from './providers.mjs'

test('reopen retains prior history but no prefix of an interrupted SQLite batch', t => {
  const dir = mkdtempSync(join(tmpdir(), 'iron-bird-recovery-'))
  t.after(() => rmSync(dir, { recursive:true, force:true }))
  const path = join(dir, 'history.db')
  const [prior, first, second] = ['prior','first','second'].map(id => JSON.stringify({ id }))
  const seed = sqliteProvider(path)
  try { seed.commit('demo', 0, [prior]) } finally { seed.close() }

  // A generator resumes only after the provider inserts the first row.
  // Exit without unwinding the transaction or calling close.
  const writer = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict'
    import { sqliteProvider } from './providers.mjs'
    const [path, prior, first, second] = process.argv.slice(1)
    const db = sqliteProvider(path)
    function* batch() {
      for (const row of [first, second]) {
        if (row === second) {
          assert.deepEqual(db.read('demo'), [prior, first])
          process.exit(73)
        }
        yield row
      }
    }
    db.commit('demo', 1, batch())
  `, path, prior, first, second], { cwd:new URL('.', import.meta.url), timeout:10000, encoding:'utf8' })
  assert.ifError(writer.error)
  assert.equal(writer.status, 73, writer.stderr)

  const recovered = sqliteProvider(path)
  try {
    assert.deepEqual(recovered.read('demo'), [prior])
    recovered.commit('demo', 1, [first, second])
  } finally { recovered.close() }
  const reopened = sqliteProvider(path)
  try { assert.deepEqual(reopened.read('demo'), [prior, first, second]) }
  finally { reopened.close() }
})
