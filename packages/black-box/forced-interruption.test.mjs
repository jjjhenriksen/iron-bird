import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sqliteProvider } from './providers.mjs'

const rows = ['prior', 'first', 'second'].map(id => JSON.stringify({ id }))
const old = rows.slice(0, 1)
const partial = rows.slice(0, 2)

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'forced-interruption-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return join(dir, 'history.db')
}

function child(path, mode) {
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict'
    import { writeSync } from 'node:fs'
    import { sqliteProvider } from './providers.mjs'
    const [path, mode, data] = process.argv.slice(1)
    const [prior, first, second] = JSON.parse(data)
    const db = sqliteProvider(path)
    function interrupt() {
      writeSync(1, mode)
      process.kill(process.pid, 'SIGKILL')
    }
    function* batch() {
      yield first
      // Resumption means the first insert returned, but the batch is still open.
      assert.deepEqual(db.read('demo'), [prior, first])
      if (mode === 'during') interrupt()
      yield second
    }
    if (mode === 'read') {
      console.log(JSON.stringify(db.read('demo')))
      db.close()
    } else {
      db.commit('demo', 0, [prior])
      db.commit('demo', 1, batch())
      if (mode === 'after') interrupt()
    }
  `, path, mode, JSON.stringify(rows)], {
    cwd: new URL('.', import.meta.url), encoding: 'utf8', timeout: 10000, killSignal: 'SIGKILL',
  })
  assert.ifError(result.error)
  if (mode === 'read') {
    assert.equal(result.status, 0, result.stderr)
    return JSON.parse(result.stdout)
  }
  assert.equal(result.signal, 'SIGKILL', result.stderr)
  assert.equal(result.stdout, mode)
}

function checkState(actual) {
  if (actual.length === old.length) {
    assert.deepEqual(actual, old)
    return 'old'
  }
  assert.deepEqual(actual, rows, 'Not a complete project state')
  return 'new'
}

for (const [mode, expected] of [['during', 'old'], ['after', 'new']]) {
  test('fresh reader sees ' + expected + ' state after SIGKILL ' + mode + ' batch', t => {
    const path = fixture(t)
    child(path, mode)
    assert.equal(checkState(child(path, 'read')), expected)
  })
}

test('reject a deliberately persisted batch prefix', t => {
  const path = fixture(t)
  const db = sqliteProvider(path)
  try { db.commit('demo', 0, partial) } finally { db.close() }
  const actual = child(path, 'read')
  assert.deepEqual(actual, partial)
  assert.throws(() => checkState(actual), /Not a complete project state/)
})
