import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'

assert.match(process.version, /^v24\./, 'Blocked: Node 24 required')
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const pin = git('rev-parse', 'HEAD')
using root = mkdtempDisposableSync(join(tmpdir(), 'clean-runner-'))
const path = name => join(root.path, name)
const cwd = path('checkout')
const env = {
  PATH: dirname(process.execPath) + ':/usr/bin:/bin',
  HOME: path('home'), TMPDIR: path('tmp'),
  npm_config_cache: path('cache'), npm_config_offline: 'true',
  npm_config_userconfig: path('user.rc'), npm_config_globalconfig: path('global.rc'),
  NODE_OPTIONS: '--no-global-search-paths'
}
for (const dir of [env.HOME, env.TMPDIR, env.npm_config_cache]) mkdirSync(dir)
const options = { cwd, env, timeout: 120_000, encoding: 'utf8', maxBuffer: 8 * 1024 ** 2 }

git('worktree', 'add', '--detach', cwd, pin)
try {
  assert.equal(git('-C', cwd, 'rev-parse', 'HEAD'), pin)
  assert.equal(git('-C', cwd, 'status', '--porcelain'), '')
  const log = execFileSync('npm', ['run', 'check'], options)
  const launches = log.split(/\r?\n/).filter(line => line.startsWith('Standalone OK:'))
  assert.deepEqual(launches.sort(), ['black-box', 'checkride', 'core', 'proof']
    .map(name => 'Standalone OK: ' + name + ' smoke.mjs'))
  console.log(pin, process.platform, process.arch, process.version,
    'npm', execFileSync('npm', ['-v'], options).trim())
  console.log(log.slice(-360))

  const fixture = path('incomplete-proof')
  cpSync(join(cwd, 'packages/proof'), fixture, {
    recursive: true, filter: file => basename(file) !== 'flight.mjs'
  })
  const result = spawnSync(process.execPath, ['smoke.mjs'], { ...options, cwd: fixture })
  if (result.error) throw result.error
  assert.equal(result.status, 1)
  assert.match(result.stderr, /ERR_MODULE_NOT_FOUND/)
  assert.match(result.stderr, /Cannot find module '.*incomplete-proof\/flight\.mjs'/)
  console.log('Omitted flight.mjs: ERR_MODULE_NOT_FOUND as expected')
} finally {
  git('worktree', 'remove', cwd)
}
