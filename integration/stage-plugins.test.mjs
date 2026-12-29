import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, copyFileSync, existsSync, linkSync, mkdirSync, mkdtempDisposableSync,
  readFileSync, renameSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const cli = join(import.meta.dirname, 'stage-plugins.mjs')
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
function run(script, ...args) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: {} })
}
function stage(root, command = 'stage') {
  const result = run(cli, command, root)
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
  assert.equal(Object.keys(files).length, 30)
  assert.equal(files['black-box/history/archive-compare.mjs'],
    hash(readFileSync(new URL('../packages/black-box/archive-compare.mjs', import.meta.url))))
  for (const path of ['OFL.txt', 'dist/control-ui/panel.css', 'dist/control-ui/panel.js']) {
    assert.ok(Object.hasOwn(files, 'review-board/' + path), 'missing Review Board asset: ' + path)
  }
  for (const path of ['OFL.txt', 'dist/control-ui/panel.css', 'dist/control-ui/panel.js',
    'dist/control-ui/inspection.js', 'dist/control-ui/records.js']) {
    assert.ok(Object.hasOwn(files, 'proof/' + path), 'missing Proof asset: ' + path)
  }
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

test('full suite is reproducible, matches the registry, and cannot substitute for legacy', () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), 'plugin-suite-'))
  const root = join(temp.path, 'suite')
  const pin = stage(root, 'stage-suite')
  assert.equal(stage(join(temp.path, 'repeat'), 'stage-suite'), pin)
  const legacy = join(temp.path, 'legacy')
  const legacyPin = stage(legacy)
  const inventory = root => JSON.parse(readFileSync(join(root, 'inventory.json')))
  const { profile, sha256 } = inventory(root)
  assert.equal(profile, 'full-suite')
  assert.equal(Object.keys(sha256).length, 136)
  for (const path of ['integration/cause-sheet.mjs', 'packages/core/support.mjs']) {
    assert.equal(sha256['field-investigation/dist/' + path],
      hash(readFileSync(new URL('../' + path, import.meta.url))))
  }
  assert.equal(sha256['black-box/history/archive-compare.mjs'],
    hash(readFileSync(new URL('../packages/black-box/archive-compare.mjs', import.meta.url))))
  const registry = JSON.parse(readFileSync(new URL('../plugins/registry.json', import.meta.url)))
  assert.equal(registry.length, 14)
  assert.deepEqual([...new Set(Object.keys(sha256).map(path => path.split('/')[0]))].sort(), registry.sort())
  for (const [path, digest] of Object.entries(inventory(legacy).sha256)) assert.equal(sha256[path], digest)
  assert.equal(run(cli, 'verify', legacy, legacyPin).status, 0)
  reject(run(cli, 'verify-suite', legacy, legacyPin))
  reject(run(cli, 'verify', root, pin))
  reject(run(cli, 'verify-suite', root, legacyPin))
  reject(run(cli, 'stage-suite', root))
  assert.equal(run(cli, 'verify-suite', root, pin).status, 0)
})

test('full-suite verification refuses missing packages, drift, links, and public roots', () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), 'plugin-suite-'))
  const root = join(temp.path, 'suite')
  const pin = stage(root, 'stage-suite')
  const check = () => reject(run(cli, 'verify-suite', root, pin))
  const pkg = join(root, 'project')
  const moved = join(temp.path, 'saved')
  renameSync(pkg, moved)
  check()
  renameSync(moved, pkg)
  const inventoryFile = join(root, 'inventory.json')
  const inventory = readFileSync(inventoryFile)
  for (const file of ['inspection-entry.mjs', 'inspection-binding.mjs', 'inspection.mjs', 'records.mjs']) {
    const path = 'project/dist/' + file
    assert.ok(JSON.parse(inventory).sha256[path], path)
    const incomplete = JSON.parse(inventory)
    delete incomplete.sha256[path]
    const truncated = JSON.stringify(incomplete, null, 2) + '\n'
    renameSync(join(root, path), moved)
    writeFileSync(inventoryFile, truncated)
    reject(run(cli, 'verify-suite', root, hash(truncated)))
    renameSync(moved, join(root, path))
  }
  const wrongEntry = 'project/package.json'
  const originalPackage = readFileSync(join(root, wrongEntry))
  const packageJson = JSON.parse(originalPackage)
  packageJson.openclaw.extensions = ['./dist/index.mjs']
  const wrongPackage = JSON.stringify(packageJson)
  const wrongInventory = JSON.parse(inventory)
  wrongInventory.sha256[wrongEntry] = hash(wrongPackage)
  const wrongBytes = JSON.stringify(wrongInventory, null, 2) + '\n'
  writeFileSync(join(root, wrongEntry), wrongPackage)
  writeFileSync(inventoryFile, wrongBytes)
  const wrong = run(cli, 'verify-suite', root, hash(wrongBytes))
  reject(wrong)
  assert.match(wrong.stderr, /Unexpected plugin identity or entry: project/)
  writeFileSync(join(root, wrongEntry), originalPackage)
  writeFileSync(inventoryFile, inventory)
  const extra = join(pkg, 'extra')
  writeFileSync(extra, 'extra')
  check()
  unlinkSync(extra)
  const entry = join(pkg, 'dist/index.mjs')
  renameSync(entry, moved)
  check()
  symlinkSync(moved, entry)
  check()
  unlinkSync(entry)
  linkSync(moved, entry)
  check()
  unlinkSync(entry)
  renameSync(moved, entry)
  const manifest = join(pkg, 'openclaw.plugin.json')
  const original = readFileSync(manifest)
  writeFileSync(manifest, original.toString() + '\n')
  check()
  writeFileSync(manifest, original)
  chmodSync(root, 0o755)
  check()
  chmodSync(root, 0o700)
  assert.equal(run(cli, 'verify-suite', root, pin).status, 0)
})

test('registry mismatch refuses suite staging before creating a destination', () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), 'plugin-suite-'))
  const script = join(temp.path, 'integration/stage-plugins.mjs')
  mkdirSync(join(temp.path, 'integration'))
  mkdirSync(join(temp.path, 'plugins'))
  copyFileSync(cli, script)
  writeFileSync(join(temp.path, 'plugins/registry.json'), '["black-box"]')
  const root = join(temp.path, 'suite')
  const result = run(script, 'stage-suite', root)
  reject(result)
  assert.match(result.stderr, /does not match the plugin registry/)
  assert.equal(existsSync(root), false)
})
