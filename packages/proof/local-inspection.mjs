// node packages/proof/local-inspection.mjs < synthetic-inspection.json
// Supply {contract, observation?, previousResult?} directly, not via a chat tool.
// Keep stdout local. A successful exit means the checker ran, not acceptance.
import { readFileSync } from 'node:fs'
import { inspect } from './inspection.mjs'

try {
  const input = JSON.parse(readFileSync(0, 'utf8'))
  const { contract, observation, previousResult } = input
  if (Object.keys(input).some(key => !['contract', 'observation', 'previousResult'].includes(key)))
    throw TypeError('Unexpected field')
  const { status, interval, needsObservation } = inspect(contract, observation, previousResult)
  console.log(JSON.stringify({ status, interval, needsObservation }))
} catch {
  // Do not echo evidence from parser errors.
  console.error('Invalid inspection input')
  process.exitCode = 1
}
