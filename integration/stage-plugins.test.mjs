import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempDisposableSync,
  readFileSync, renameSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const cli = join(import.meta.dirname, 'stage-plugins.mjs')
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
function run(script, ...args) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: {} })
}
function stage(root) {
  const result = run(cli, 'stage', root)
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /^[a-f0-9]{64}\n$/)
  return result.stdout.trim()
}
function reject(result) {
  assert.equal(result.status, 1, result.stderr)
  assert.equal(result.stdout, '')
}

test('fresh private builds match byte for byte and never overlay a destination', () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), 'plugin-stage-'))
  const root = join(temp.path, 'one')
  const pin = stage(root)
  assert.equal(statSync(root).mode & 0o777, 0o700)
  assert.equal(stage(join(temp.path, 'second build')), pin)
  const bytes = readFileSync(join(root, 'inventory.json'))
  assert.equal(hash(bytes), pin)
  const files = JSON.parse(bytes).sha256
  assert.equal(Object.keys(files).length, 19)
  for (const [path, digest] of Object.entries(files)) {
    assert.equal(hash(readFileSync(join(root, path))), digest)
  }
  reject(run(cli, 'stage', root))
  assert.equal(run(cli, 'verify', root, pin).status, 0)
  reject(run(cli, 'verify', root))
  reject(run(cli, 'verify', root, '0'.repeat(64)))
  chmodSync(root, 0o755)
  reject(run(cli, 'verify', root, pin))
})

test('reject drift even if the local inventory is rewritten to match', () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), 'plugin-stage-'))
  const root = join(temp.path, 'set')
  const pin = stage(root)
  const check = () => reject(run(cli, 'verify', root, pin))
  const extra = join(root, 'proof/dist/extra')
  writeFileSync(extra, 'extra')
  check()
  unlinkSync(extra)
  const path = 'review-board/index.mjs'
  const entry = join(root, path)
  const saved = join(temp.path, 'saved')
  renameSync(entry, saved)
  check()
  symlinkSync(saved, entry)
  check()
  unlinkSync(entry)
  writeFileSync(entry, 'changed')
  check()
  const file = join(root, 'inventory.json')
  const inventory = JSON.parse(readFileSync(file))
  inventory.sha256[path] = hash('changed')
  writeFileSync(file, JSON.stringify(inventory, null, 2) + '\n')
  check()
})

test('a failing builder leaves neither a partial set nor a pin', () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), 'plugin-stage-'))
  const script = join(temp.path, 'integration/stage-plugins.mjs')
  mkdirSync(join(temp.path, 'integration'))
  copyFileSync(cli, script)
  const builder = join(temp.path, 'plugins/black-box')
  mkdirSync(builder, { recursive: true })
  writeFileSync(join(builder, 'build.mjs'), "import { mkdirSync } from 'node:fs'; mkdirSync(process.argv[2]); process.exit(2)")
  const root = join(temp.path, 'set')
  reject(run(script, 'stage', root))
  assert.equal(existsSync(root), false)
})
