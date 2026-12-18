// Offline companion only. No shell, caller-supplied paths, or external model input.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const executable = '/opt/homebrew/Cellar/z3/4.15.3/bin/z3'
const required = Object.freeze({ name: 'Z3', version: '4.15.3',
  sha256: 'bb69af15f9522357bd8ae3826ca669b035673ff41bc5b4023d3e4d6548a2737f' })
const hash = data => createHash('sha256').update(data).digest('hex')

export function checkState(model) {
  if (model !== 'guarded' && model !== 'faulty') throw TypeError('Expected guarded or faulty')
  const guarded = model === 'guarded'
  const assumptions = ['Single Boolean state, no reachability or timing',
    guarded ? 'An open guard inhibits running' : 'No guard constraint']
  const input = [
    '(get-info :version)', '(declare-const opened Bool)', '(declare-const running Bool)',
    guarded ? '(assert (=> opened (not running)))' : '(assert true)',
    '(assert (and opened running))', '(check-sat)', ''
  ].join('\n')
  const receipt = { source: 'synthetic', model, revision: 1, assumptions,
    query: 'Can opened and running both be true?', modelHash: hash(input),
    required, scope: 'One state only; no physical test or deployment verdict.' }
  const unavailable = reason => ({ ...receipt, verdict: 'Not run', reason })
  try {
    if (hash(readFileSync(executable)) !== required.sha256) return unavailable('Solver pin mismatch')
  } catch {
    return unavailable('Solver unavailable')
  }
  const result = spawnSync(executable, ['-in', '-smt2'], {
    input, encoding: 'utf8', env: {}, timeout: 3000, killSignal: 'SIGKILL', maxBuffer: 4096
  })
  if (result.error || result.status !== 0 || result.stderr) return unavailable('Solver execution failed')
  for (const verdict of ['sat', 'unsat']) {
    if (result.stdout === '(:version "' + required.version + '")\n' + verdict + '\n')
      return { ...receipt, verdict, solver: required }
  }
  return unavailable('Unexpected version or inconclusive output')
}

if (import.meta.main) {
  if (process.argv.length !== 3) throw TypeError('Supply exactly one built-in model')
  console.log(JSON.stringify(checkState(process.argv[2])))
}
