import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const stages = [
  ['local', process.execPath, ['scripts/profile.mjs', 'local']],
  ['integration', process.execPath, ['scripts/profile.mjs', 'integration']],
  ['check', 'npm', ['run', 'check']]
]

if (process.argv.length !== 2) throw Error('Expected no arguments')
const cwd = resolve(import.meta.dirname, '..')
for (const [stage, command, args] of stages) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit' })
  const status = result.error ? 'blocked' : result.status === 0 ? 'passed' : 'failed'
  console.log('regression ' + stage + ': ' + status)
  if (status !== 'passed') process.exitCode = 1
}
