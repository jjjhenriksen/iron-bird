import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

// Explicit runtime boundaries: a builder change needs a packaging review.
const plugins = [
  ['black-box', 'index.mjs', 'history/index.mjs', 'history/providers.mjs', 'history/promotion.mjs', 'history/archive-compare.mjs'],
  ['proof', 'dist/index.mjs', 'dist/inspection.mjs', 'dist/records.mjs', 'OFL.txt',
    'dist/control-ui/panel.css', 'dist/control-ui/panel.js', 'dist/control-ui/inspection.js',
    'dist/control-ui/records.js'],
  ['review-board', 'index.mjs', 'OFL.txt', 'dist/control-ui/panel.css', 'dist/control-ui/panel.js',
    'checkride/index.mjs', 'checkride/policy.mjs', 'integration/reviewer.mjs', 'integration/peer-controls.mjs']
]
// Reviewed against the pinned builders; never derive this list from staged output.
const suite = [
  ...plugins,
  ['assurance', 'dist/index.mjs', 'dist/core.mjs'],
  ['change-impact', 'dist/index.mjs', 'dist/records.mjs',
    'OFL.txt', 'dist/control-ui/panel.css', 'dist/control-ui/panel.js'],
  ['continuous-improvement', 'dist/index.mjs', 'dist/intelligence/paired-disagreement.mjs',
    'dist/packages/black-box/accuracy.mjs', 'dist/packages/black-box/overlap.mjs',
    'dist/packages/black-box/paired.mjs'],
  ['evidence-exchange', 'index.mjs', 'OFL.txt', 'dist/control-ui/panel.css',
    'dist/control-ui/panel.js', 'dist/control-ui/validate.js'],
  ['field-investigation', 'dist/plugins/field-investigation/index.mjs', 'dist/integration/cause-sheet.mjs',
    'dist/plugins/field-investigation/baseline.mjs', 'dist/plugins/field-investigation/effectiveness.mjs',
    ...['configuration-diff', 'design-fork', 'effectiveness', 'incident', 'index',
      'inspection-plan', 'installations', 'quarantine', 'support', 'verification-matrix']
      .map(name => 'dist/packages/core/' + name + '.mjs')],
  ['formal-workbench', 'dist/index.mjs', 'dist/Guard.lean', 'dist/checker.mjs', 'dist/lean.mjs', 'dist/smt.mjs'],
  ['project', 'dist/inspection-entry.mjs', 'dist/index.mjs', 'dist/inspection-binding.mjs',
    'dist/inspection.mjs', 'dist/records.mjs', 'OFL.txt', 'dist/civil.json', 'dist/compose.mjs', 'dist/control-ui/panel.css',
    'dist/control-ui/panel.js', 'dist/core.mjs', 'dist/education.json', 'dist/lifecycle.json', 'dist/storage.mjs'],
  ['requirements', 'dist/index.mjs', 'OFL.txt', 'dist/control-ui/panel.css', 'dist/control-ui/panel.js',
    'dist/control-ui/trace.mjs', 'dist/trace.mjs',
    ...['index', 'interview-requirement', 'verification-matrix']
      .flatMap(name => ['dist/core/', 'dist/control-ui/core/'].map(dir => dir + name + '.mjs'))],
  ['risk', 'index.mjs', 'core/index.mjs', 'core/hazard-trace.mjs'],
  ['standards-watch', 'dist/index.mjs', 'dist/core.mjs'],
  ['test-stand', 'dist/index.mjs', 'OFL.txt', 'dist/control-ui/panel.css',
    'dist/control-ui/panel.js', 'dist/inspection.mjs', 'dist/records.mjs']
]

function select(full) {
  if (!full) return plugins
  const registry = JSON.parse(readFileSync(new URL('../plugins/registry.json', import.meta.url)))
  if (!Array.isArray(registry) || !isDeepStrictEqual(registry.sort(), suite.map(([name]) => name).sort()))
    throw Error('Full-suite inventory does not match the plugin registry')
  return suite
}

const inventory = 'inventory.json'
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

function read(root, path) {
  const file = join(root, path)
  const stat = lstatSync(file)
  if (!stat.isFile() || stat.nlink !== 1 || !stat.size) throw Error('Invalid file: ' + path)
  return readFileSync(file)
}

function inspect(root, complete, full, selected) {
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

  const paths = selected.flatMap(([name, ...runtime]) =>
    ['README.md', 'package.json', 'openclaw.plugin.json', ...runtime].map(file => name + '/' + file))
  checkDirectory('', complete ? [...paths, inventory] : paths)
  const files = {}
  for (const path of paths.sort()) files[path] = digest(read(root, path))
  for (const [name, entry] of selected) {
    const pkg = JSON.parse(read(root, name + '/package.json'))
    const manifest = JSON.parse(read(root, name + '/openclaw.plugin.json'))
    if (full && manifest.controlUi !== undefined) {
      const { entry: panel, styles } = manifest.controlUi
      const declared = [panel, ...(styles ?? [])]
      if ((styles !== undefined && !Array.isArray(styles)) ||
          declared.some(path => !Object.hasOwn(files, name + '/' + path)))
        throw Error('Unexpected panel entry or stylesheet: ' + name)
    }
    if (manifest.id !== 'iron-bird-' + name || pkg.name !== manifest.id ||
        pkg.private !== true || pkg.type !== 'module' ||
        !isDeepStrictEqual(pkg.openclaw?.extensions, ['./' + entry]))
      throw Error('Unexpected plugin identity or entry: ' + name)
  }
  return Buffer.from(JSON.stringify({ schemaVersion: 1, ...(full ? { profile: 'full-suite' } : {}), sha256: files }, null, 2) + '\n')
}

function verify(root, pin, full, selected) {
  const expected = inspect(root, true, full, selected)
  if (!expected.equals(read(root, inventory)) || digest(expected) !== pin)
    throw Error('Inventory or SHA-256 pin mismatch')
}

function stage(root, full, selected) {
  mkdirSync(root, { mode: 0o700 }) // Exclusive; never clean up a pre-existing destination.
  try {
    for (const [name] of selected) {
      const builder = join(import.meta.dirname, '..', 'plugins', name, 'build.mjs')
      execFileSync(process.execPath, [builder, join(root, name)], { cwd: root, env: {} })
    }
    const bytes = inspect(root, false, full, selected)
    writeFileSync(join(root, inventory), bytes, { flag: 'wx', mode: 0o600 })
    const pin = digest(bytes)
    verify(root, pin, full, selected)
    return pin
  } catch (error) {
    rmSync(root, { recursive: true, force: true })
    throw error
  }
}

const [command, directory, pin, ...extra] = process.argv.slice(2)
try {
  const full = command === 'stage-suite' || command === 'verify-suite'
  if (directory && ['stage', 'stage-suite'].includes(command) && pin === undefined) {
    console.log(stage(resolve(directory), full, select(full)))
  } else if (directory && ['verify', 'verify-suite'].includes(command) &&
      !extra.length && /^[a-f0-9]{64}$/.test(pin)) {
    verify(resolve(directory), pin, full, select(full))
    const label = full ? '14 plugin packages (full suite)' : 'three plugin packages'
    console.log('Verified ' + label + ' against the pinned inventory. Host testing not run.')
  } else {
    throw Error('Usage: node integration/stage-plugins.mjs stage|stage-suite NEW_DIR | verify|verify-suite DIR SHA256')
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
