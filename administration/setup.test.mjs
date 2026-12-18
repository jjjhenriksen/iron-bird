import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sqliteStore } from '../packages/core/storage.mjs'
import { previewSetup } from './setup.mjs'

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'iron-bird setup-'))
  t.after(() => rmSync(dir, { recursive: true }))
  return dir
}

test('cancel twice without creating a database or configuration', t => {
  const dir = fixture(t)
  const plan = previewSetup(dir)
  assert.equal(plan.state.status, 'preview')
  assert.equal(plan.state.storage, 'sqlite')
  assert.deepEqual(readdirSync(dir), [])
  plan.cancel()
  plan.cancel()
  assert.deepEqual(plan.state, { synthetic: true, status: 'cancelled' })
  assert.deepEqual(readdirSync(dir), [])
})

test('a separate explicit Core open can use the proposed file', t => {
  const dir = fixture(t)
  const { file } = previewSetup(dir).state
  assert.deepEqual(readdirSync(dir), [])
  sqliteStore(file).close()
  assert.ok(readdirSync(dir).includes('iron-bird.sqlite'))
  assert.match(previewSetup(dir).state.reason, /already exist/)
})

test('reject incompatible paths and preserve database and recovery bytes', t => {
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    const dir = fixture(t)
    const name = 'iron-bird.sqlite' + suffix
    const file = join(dir, name)
    writeFileSync(file, 'sentinel')
    for (const path of [dir, file, join(dir, 'missing'), 'relative']) {
      const { state } = previewSetup(path)
      assert.equal(state.status, 'blocked')
      assert.match(state.reason, /Choose/)
      assert.ok(!('file' in state))
    }
    assert.deepEqual(readdirSync(dir), [name])
    assert.equal(readFileSync(file, 'utf8'), 'sentinel')
  }
})
