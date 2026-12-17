import test from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'lesson-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  for (const file of ['exercise.mjs','index.mjs','software.json','bench.json','external.json'])
    cpSync(new URL(file, import.meta.url), join(cwd, file))
  const run = () => spawnSync(process.execPath, ['exercise.mjs'], { cwd, encoding: 'utf8' })
  return { cwd, run }
}

test('fixed exercises refuse stale pack scope before emitting results', t => {
  const { cwd, run } = fixture(t)
  assert.equal(JSON.parse(run().stdout).bench[1].status, 'accepted')
  for (const [file, change] of [
    ['bench.json', { revision: 2, criterion: 'Drawing B: 10.00 ± 0.01 mm' }],
    ['bench.json', { criterion: 'Drawing C only' }],
    ['software.json', { revision: '1' }],
    ['software.json', { id: 'different' }]
  ]) {
    const path = join(cwd, file)
    const original = readFileSync(path, 'utf8')
    writeFileSync(path, JSON.stringify({ ...JSON.parse(original), ...change }))
    const result = run()
    assert.equal(result.status, 1)
    assert.match(result.stderr, /stale exercise/i)
    assert.equal(result.stdout, '')
    writeFileSync(path, original)
  }
})

test('external pack IDs cannot shadow observations in the report', t => {
  const { cwd, run } = fixture(t)
  const path = join(cwd, 'external.json')
  const pack = JSON.parse(readFileSync(path, 'utf8'))
  for (const id of ['repeat', 'A']) {
    writeFileSync(path, JSON.stringify({ ...pack, id, revision: 1 }))
    const result = run()
    assert.equal(result.stdout.length, 0)
    assert.match(result.stderr, /Duplicate report ID/)
    assert.equal(result.status, 1)
  }
  writeFileSync(path, JSON.stringify({ ...pack, id: 'external-A' }))
  assert.equal(JSON.parse(run().stdout).packs[2].id, 'external-A')
})
