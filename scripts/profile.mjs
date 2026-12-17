import { execFileSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'

const local = ['packages', 'packs', 'formal', 'skills', 'templates', 'scripts']
const integration = ['integration', 'demo', 'plugins']

function offline(groups) {
  execFileSync(process.execPath, ['--test', ...groups.map(dir => dir + '/**/*.test.mjs')], {
    cwd: resolve(import.meta.dirname, '..'), stdio: 'inherit',
    env: { PATH: process.env.PATH, TZ: 'UTC', TMPDIR: realpathSync(tmpdir()) }
  })
}

export async function runProfile(profile = 'local', host = null, log = console.log) {
  if (profile === 'local' || profile === 'integration') {
    log('profile=' + profile + ' mode=offline')
    offline(profile === 'local' ? local : integration)
    return
  }
  if (profile !== 'live') throw Error('Unknown test profile')
  log('profile=live mode=authorization-required')
  // Only the host knows the current grant, target, and operation.
  // Obtain a scoped operation from its local policy check, never a CLI flag.
  const operation = await host?.authorize?.()
  if (typeof operation !== 'function') throw Error('Blocked: no authorized live operation')
  log('profile=live mode=authorized')
  await operation()
}

if (import.meta.main) {
  try {
    if (process.argv.length > 3) throw Error('Expected one profile')
    await runProfile(process.argv[2])
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
