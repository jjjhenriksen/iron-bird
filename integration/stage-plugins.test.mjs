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
  const expected = [
    ...['black-box', 'proof', 'review-board'].flatMap(name =>
      ['README.md', 'openclaw.plugin.json', 'package.json'].map(file => name + '/' + file)),
    'black-box/index.mjs', 'black-box/history/index.mjs', 'black-box/history/providers.mjs',
    'black-box/history/promotion.mjs',
    'proof/dist/index.mjs', 'proof/dist/inspection.mjs', 'proof/dist/records.mjs',
    'review-board/index.mjs', 'review-board/checkride/index.mjs', 'review-board/checkride/policy.mjs',
    'review-board/integration/reviewer.mjs', 'review-board/integration/peer-controls.mjs',
    'review-board/dist/control-ui/index.js', 'review-board/dist/control-ui/index.css'
  ]
  assert.deepEqual(Object.keys(files), expected.sort())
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

test('require the exact review-board panel declaration and assets', () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), 'plugin-panel-'))
  const root = join(temp.path, 'set')
  const pin = stage(root)
  const check = pattern => {
    const result = run(cli, 'verify', root, pin)
    reject(result)
    assert.match(result.stderr, pattern)
  }
  const ui = join(root, 'review-board/dist/control-ui')
  const extra = join(ui, 'extra.js')
  writeFileSync(extra, 'extra')
  check(/Unexpected contents/)
  unlinkSync(extra)
  for (const file of ['index.js', 'index.css']) {
    const path = join(ui, file)
    const saved = join(temp.path, file)
    renameSync(path, saved)
    check(/Unexpected contents/)
    symlinkSync(saved, path)
    check(/Invalid file/)
    unlinkSync(path)
    writeFileSync(path, 'changed')
    check(/pin mismatch/)
    renameSync(saved, path)
  }
  const file = join(root, 'review-board/openclaw.plugin.json')
  const manifest = JSON.parse(readFileSync(file))
  const panel = manifest.controlUi
  for (const controlUi of [undefined, { ...panel, entry: 'index.js' }, { ...panel, styles: [] },
    { ...panel, activation: 'settings-only' }]) {
    writeFileSync(file, JSON.stringify({ ...manifest, controlUi }))
    check(/Unexpected controlUi: review-board/)
  }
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
