import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { discoverPlugins } from './registry.mjs'

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'ib-registry-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  copyFileSync(new URL('./registry.mjs', import.meta.url), join(root, 'registry.mjs'))
  for (const name of ['one', 'two']) {
    const dir = join(root, name)
    mkdirSync(dir)
    writeFileSync(join(dir, 'openclaw.plugin.json'), '{"id":"trial"}')
    writeFileSync(join(dir, 'index.mjs'),
      "import { writeFileSync } from 'node:fs'; writeFileSync(new URL('ran', import.meta.url), 'yes')")
  }
  return { root, list: names => writeFileSync(join(root, 'registry.json'), JSON.stringify(names)) }
}

test('restart discovers one listed manifest; collisions execute neither candidate', t => {
  const { root, list } = fixture(t)
  const run = () => spawnSync(process.execPath, ['registry.mjs'], { cwd: root, encoding: 'utf8', timeout: 5000 })
  list(['one'])
  for (let i = 0; i < 2; i++) {
    const child = run()
    assert.equal(child.status, 0, child.stderr)
    assert.deepEqual(JSON.parse(child.stdout), ['trial'])
  }
  for (const order of [['one', 'two'], ['two', 'one'], ['one', 'one']]) {
    list(order)
    const child = run()
    assert.equal(child.status, 1)
    assert.match(child.stderr, /Duplicate plugin ID/)
    assert.equal(child.stdout, '')
  }
  for (const name of ['one', 'two']) assert.equal(existsSync(join(root, name, 'ran')), false)
})

test('reject traversal, symlinks and invalid IDs', t => {
  const { root, list } = fixture(t)
  list(['../one'])
  assert.throws(() => discoverPlugins(root), /Invalid plugin directory/)
  symlinkSync('one', join(root, 'alias'), 'dir')
  list(['alias'])
  assert.throws(() => discoverPlugins(root), /Expected local directory/)
  list(['one'])
  writeFileSync(join(root, 'one/openclaw.plugin.json'), '{"id":" trial"}')
  assert.throws(() => discoverPlugins(root), /Invalid plugin ID/)
})

test('explicit suite inventory', () => {
  const registry = discoverPlugins()
  assert.deepEqual([...registry.keys()], [
    'iron-bird-black-box', 'iron-bird-proof', 'iron-bird-review-board',
    'iron-bird-requirements', 'iron-bird-risk', 'iron-bird-project',
    'iron-bird-test-stand', 'iron-bird-continuous-improvement',
    'iron-bird-assurance', 'iron-bird-change-impact', 'iron-bird-evidence-exchange',
    'iron-bird-field-investigation', 'iron-bird-formal-workbench', 'iron-bird-standards-watch'
  ])
  for (const [id, { directory }] of registry) assert.equal(id, 'iron-bird-' + directory)
  for (let i = 0; i < 2; i++) {
    const child = spawnSync(process.execPath, ['registry.mjs'],
      { cwd: import.meta.dirname, encoding: 'utf8', timeout: 5000 })
    assert.equal(child.status, 0, child.stderr)
    assert.deepEqual(JSON.parse(child.stdout), [...registry.keys()])
  }
  for (const name of ['project', 'requirements', 'risk', 'test-stand', 'continuous-improvement']) {
    const { directory, manifest } = registry.get('iron-bird-' + name)
    assert.equal(directory, name)
    assert.match(manifest.version, /^\d+\.\d+\.\d+$/)
  }
})

test('a missing ID after a valid manifest produces no partial list', t => {
  const { root, list } = fixture(t)
  list(['one', 'two'])
  writeFileSync(join(root, 'two/openclaw.plugin.json'), '{}')
  const child = spawnSync(process.execPath, ['registry.mjs'], { cwd: root, encoding: 'utf8', timeout: 5000 })
  assert.equal(child.status, 1)
  assert.match(child.stderr, /Invalid plugin ID/)
  assert.equal(child.stdout, '')
})

test('each built plugin carries the same distinct task description in both manifests', async t => {
  const { readFileSync } = await import('node:fs')
  const read = path => JSON.parse(readFileSync(path, 'utf8'))
  const root = mkdtempSync(join(tmpdir(), 'ib-descriptions-'))
  t.after(() => rmSync(root, { recursive:true, force:true }))
  const descriptions = new Set()
  for (const name of read(join(import.meta.dirname, 'registry.json'))) {
    const source = join(import.meta.dirname, name)
    const output = join(root, name)
    const text = read(join(source, 'package.json')).description
    assert.equal(typeof text, 'string', name)
    assert.ok(text.trim() === text && text.length > 0 && text.length <= 160, name)
    assert.ok(!descriptions.has(text), name)
    descriptions.add(text)
    const build = spawnSync(process.execPath, [join(source, 'build.mjs'), output], { encoding:'utf8' })
    assert.equal(build.status, 0, build.stderr)
    for (const dir of [source, output]) {
      for (const file of ['package.json', 'openclaw.plugin.json'])
        assert.equal(read(join(dir, file)).description, text, name + '/' + file)
    }
  }
})
