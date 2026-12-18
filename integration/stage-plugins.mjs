import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

// Explicit runtime boundaries: a builder change needs a packaging review.
const plugins = [
  ['black-box', 'index.mjs', 'history/index.mjs', 'history/providers.mjs', 'history/promotion.mjs'],
  ['proof', 'dist/index.mjs', 'dist/inspection.mjs', 'dist/records.mjs'],
  ['review-board', 'index.mjs', 'checkride/index.mjs', 'checkride/policy.mjs', 'integration/reviewer.mjs', 'integration/peer-controls.mjs']
]
const panels = {
  'review-board': { entry: 'dist/control-ui/index.js', styles: ['dist/control-ui/index.css'] }
}
const inventory = 'inventory.json'
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

function read(root, path) {
  const file = join(root, path)
  const stat = lstatSync(file)
  if (!stat.isFile() || stat.nlink !== 1 || !stat.size) throw Error('Invalid file: ' + path)
  return readFileSync(file)
}

function inspect(root, complete) {
  const stat = lstatSync(root)
  if (!stat.isDirectory() || stat.uid !== process.getuid() || (stat.mode & 0o777) !== 0o700)
    throw Error('Expected a private, owner-only directory (0700)')

  // Check directories before reading their children. Never take paths from the inventory.
  function checkDirectory(path, paths) {
    const dir = join(root, path)
    const names = [...new Set(paths.map(file => file.split('/')[0]))].sort()
    if (!lstatSync(dir).isDirectory() || !isDeepStrictEqual(readdirSync(dir).sort(), names))
      throw Error('Unexpected contents: ' + (path || 'staging root'))
    for (const name of names) {
      const children = paths.filter(file => file.startsWith(name + '/'))
      if (children.length) checkDirectory(join(path, name), children.map(file => file.slice(name.length + 1)))
    }
  }

  const paths = plugins.flatMap(([name, ...runtime]) => {
    const panel = panels[name]
    const assets = panel ? [panel.entry, ...panel.styles] : []
    return ['README.md', 'package.json', 'openclaw.plugin.json', ...runtime, ...assets]
      .map(file => name + '/' + file)
  })
  checkDirectory('', complete ? [...paths, inventory] : paths)
  const files = {}
  for (const path of paths.sort()) files[path] = digest(read(root, path))
  for (const [name, entry] of plugins) {
    const pkg = JSON.parse(read(root, name + '/package.json'))
    const manifest = JSON.parse(read(root, name + '/openclaw.plugin.json'))
    if (!isDeepStrictEqual(manifest.controlUi, panels[name]))
      throw Error('Unexpected controlUi: ' + name)
    if (manifest.id !== 'iron-bird-' + name || pkg.name !== manifest.id ||
        pkg.private !== true || pkg.type !== 'module' ||
        !isDeepStrictEqual(pkg.openclaw?.extensions, ['./' + entry]))
      throw Error('Unexpected plugin identity or entry: ' + name)
  }
  return Buffer.from(JSON.stringify({ schemaVersion: 1, sha256: files }, null, 2) + '\n')
}

function verify(root, pin) {
  const expected = inspect(root, true)
  if (!expected.equals(read(root, inventory)) || digest(expected) !== pin)
    throw Error('Inventory or SHA-256 pin mismatch')
}

function stage(root) {
  mkdirSync(root, { mode: 0o700 }) // Exclusive; never clean up a pre-existing destination.
  try {
    for (const [name] of plugins) {
      const builder = join(import.meta.dirname, '..', 'plugins', name, 'build.mjs')
      execFileSync(process.execPath, [builder, join(root, name)], { cwd: root, env: {} })
    }
    const bytes = inspect(root, false)
    writeFileSync(join(root, inventory), bytes, { flag: 'wx', mode: 0o600 })
    const pin = digest(bytes)
    verify(root, pin)
    return pin
  } catch (error) {
    rmSync(root, { recursive: true, force: true })
    throw error
  }
}

const [command, directory, pin, ...extra] = process.argv.slice(2)
try {
  if (directory && command === 'stage' && pin === undefined) {
    console.log(stage(resolve(directory)))
  } else if (directory && command === 'verify' && !extra.length && /^[a-f0-9]{64}$/.test(pin)) {
    verify(resolve(directory), pin)
    console.log('Verified three plugin packages against the pinned inventory. Host testing not run.')
  } else {
    throw Error('Usage: node integration/stage-plugins.mjs stage NEW_DIR | verify DIR SHA256')
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
