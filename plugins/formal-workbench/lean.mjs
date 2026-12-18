// Offline only. Feed Lean the checked bytes, not a caller path.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const executable = join(homedir(), '.elan/toolchains/leanprover--lean4---v4.36.0/bin/lean')
const required = Object.freeze({ name: 'Lean', version: '4.36.0',
  sha256: 'a4c5d3dfc1672faf014e59bd17724035259ff0d22a4ffbdf5a75e142f564817e' })
const hash = bytes => createHash('sha256').update(bytes).digest('hex')

export function proveGuard() {
  const receipt = { source: 'synthetic', property: 'Open/on is unreachable',
    assumptions: ['Initially open/off', 'Only atomic close, start, stop and release as in Guard.lean'],
    modelHash: '3df61dd8095560f08fe0e4e906ee8c926673abad029e503d3de471af2eb6ae57',
    required, scope: 'Guard.lean only; no implementation or physical qualification.' }
  const unavailable = reason => ({ ...receipt, verdict: 'Not run', reason })
  let input
  try {
    input = readFileSync(new URL('./Guard.lean', import.meta.url))
    if (hash(input) !== receipt.modelHash) return unavailable('Fixture pin mismatch')
    if (hash(readFileSync(executable)) !== required.sha256) return unavailable('Lean pin mismatch')
  } catch {
    return unavailable('Fixture or Lean unavailable')
  }
  const result = spawnSync(executable, ['--stdin'], {
    input, env: {}, encoding: 'utf8', timeout: 15000, killSignal: 'SIGKILL', maxBuffer: 8192
  })
  if (result.error) return unavailable('Lean execution unavailable')
  if (result.status !== 0 || result.stderr ||
      result.stdout !== "'guarded' does not depend on any axioms\n")
    return { ...receipt, verdict: 'Unconfirmed', reason: 'Check Lean diagnostics and axiom report' }
  return { ...receipt, verdict: 'Proved', theorem: 'guarded', checker: required }
}

if (import.meta.main) {
  if (process.argv.length !== 2) throw TypeError('No inputs accepted')
  console.log(JSON.stringify(proveGuard()))
}
