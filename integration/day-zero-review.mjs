import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

const [directory, pin, destination, consent, ...extra] = process.argv.slice(2)
const id = 'iron-bird-review-board'
try {
  if (!directory || !destination || !/^[a-f0-9]{64}$/.test(pin ?? '') ||
      consent !== '--confirm-source-and-capabilities' || extra.length) {
    throw Error('Usage: node integration/day-zero-review.mjs PACKAGES SHA256 NEW_PROFILE --confirm-source-and-capabilities')
  }
  const source = resolve(directory)
  const profile = resolve(destination)
  execFileSync(process.execPath, [join(import.meta.dirname, 'stage-plugins.mjs'), 'verify', source, pin],
    { stdio: 'inherit' })
  mkdirSync(profile, { mode: 0o700 }) // Existing profiles are never accepted.
  const env = {
    PATH: process.env.PATH,
    HOME: profile,
    OPENCLAW_STATE_DIR: join(profile, 'state'),
    OPENCLAW_CONFIG_PATH: join(profile, 'state', 'openclaw.json')
  }
  const cli = (...args) => execFileSync('openclaw', args, {
    cwd: profile, env, stdio: ['ignore', 'inherit', 'inherit'], timeout: 60_000
  })
  cli('plugins', 'install', join(source, 'review-board'), '--force', '--accept-capabilities', '--no-enable')
  const batch = JSON.stringify([
    { path: 'gateway.mode', value: 'local' },
    { path: 'gateway.bind', value: 'loopback' },
    { path: 'plugins.allow', value: [id] },
    { path: 'plugins.entries.' + id, value: { enabled: true, config: {
      allowPlanning: true, projectId: 'day-zero', revision: 1, scope: 'synthetic',
      pin: 'a'.repeat(64), minimum: 2, required: ['time', 'dates']
    } } }
  ])
  cli('config', 'set', '--batch-json', batch, '--dry-run')
  cli('config', 'set', '--batch-json', batch)
  cli('config', 'validate')
  console.log('Review Board configured in a fresh profile. Gateway and reviewers not started.')
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
