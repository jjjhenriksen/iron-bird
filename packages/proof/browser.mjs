import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { flightContract } from './flight.mjs'
import { envelope, nonblank, result } from './records.mjs'

export function browserCase(projectId, revision) {
  const flight = flightContract(projectId, revision)
  const { id, departure, arrival } = flight.cases[0]
  return { ...envelope(projectId, 'CR-001-browser', revision),
    dependencies:[{ id:flight.id, revision }, ...flight.dependencies],
    viewport:{ width:1280, height:720 }, input:{ id, departure, arrival },
    target:'arrival-day', expected:'+1 day' }
}

// Compare a trusted browser adapter's trace extract. Never substitute a function run.
export function checkBrowser(input, review, trace) {
  const contract = browserCase(input.projectId, input.revision)
  if (!isDeepStrictEqual(input, contract)) throw new TypeError('Unexpected browser case')
  const block = reason => result(contract, 'blocked', reason)
  if (review?.authorized !== true || review.executed !== true || review.kind !== 'browser' ||
      !nonblank(review.runId) || !nonblank(review.sha256) || typeof trace !== 'string')
    return block('Authorized browser execution and trace required')
  const sha256 = createHash('sha256').update(trace).digest('hex')
  if (sha256 !== review.sha256) return block('Trace digest mismatch')
  let capture
  try { capture = JSON.parse(trace) } catch { return block('Unreadable browser trace') }
  if (capture?.runId !== review.runId || capture.kind !== 'browser' ||
      !isDeepStrictEqual(capture.contract, contract) ||
      !isDeepStrictEqual(capture.viewport, contract.viewport) ||
      capture.target !== contract.target || typeof capture.visibleText !== 'string')
    return block('Missing or mismatched browser observation')
  const matches = capture.visibleText === contract.expected
  return result(contract, matches ? 'passed' : 'failed',
    matches ? 'Next-day label visible' : 'Next-day label mismatch',
    { runId:review.runId, sha256, visibleText:capture.visibleText })
}
