import { reviewerLauncher } from './reviewer.mjs'
import { observationCandidate } from './observation-candidate.mjs'
import { checkCitations } from '../packages/proof/citations.mjs'

// Coordinator only. Supply the trusted digest independently of the task.
// Retain the pending handle for reconciliation. No seal or isolation authority.
export async function launchBoundObservations(host, agentId, expectedPin,
  { taskId, reviewerId, revision, snapshot, pin, x }) {
  const launch = reviewerLauncher(host, agentId, expectedPin, 'observations')
  if (!checkCitations(snapshot, expectedPin, x, '[]').expectedCount)
    throw Error('No matching observations')
  const scope = 'For every [x,y] row with x exactly equal to ' + x +
    ', list [one-based source row number,y] in source order, including repeated values.'
  const handle = await launch({ taskId, reviewerId, revision, snapshot, pin, scope })
  async function collect() {
    const report = await observationCandidate(handle)
    const check = checkCitations(snapshot, expectedPin, x, JSON.stringify(report.matched))
    if (!check.matches) throw Error('Incomplete or incorrect source citations')
    return { ...report, pin:expectedPin, x }
  }
  return Object.freeze({ handle, collect })
}
