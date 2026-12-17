import { createHash } from 'node:crypto'
import { reviewerLauncher, reviewerCandidate } from './reviewer.mjs'
import { observationCandidate } from './observation-candidate.mjs'
import { checkCitations } from '../packages/proof/citations.mjs'

// Coordinator only. Supply the trusted digest independently of the task.
// Retain the pending handle for reconciliation. No seal or isolation authority.
// Select citations before dispatch, never as a fallback for a failed report.
export async function launchBoundObservations(host, agentId, expectedPin,
  { taskId, reviewerId, revision, snapshot, pin, x }, format = 'observations') {
  if (!['observations', 'citations'].includes(format)) throw Error('Invalid observation format')
  if (pin !== expectedPin) throw Error('Observation task pin mismatch')
  if (!checkCitations(snapshot, expectedPin, x, '[]').expectedCount)
    throw Error('No matching observations')
  // Label every validated row, not only matches. The transport pin covers
  // the derived view; collection still checks the original source bytes.
  const view = JSON.stringify(JSON.parse(snapshot).map(([a,b], i) => [i + 1,a,b]))
  const viewPin = createHash('sha256').update(view).digest('hex')
  const launch = reviewerLauncher(host, agentId, viewPin, format)
  const scope = 'For every [row,x,y] with x exactly equal to ' + x +
    ', copy [row,y] in source order, including repeated values. Do not renumber.'
  const handle = await launch({ taskId, reviewerId, revision, snapshot:view, pin:viewPin, scope })
  async function collect() {
    if (format === 'citations') {
      const { text } = await reviewerCandidate(handle)
      // Check raw numeric tokens before parsing them into rounded JS numbers.
      if (!checkCitations(snapshot, expectedPin, x, text).matches)
        throw Error('Incomplete or incorrect source citations')
      const matched = JSON.parse(text)
      let minY = Infinity
      let maxY = -Infinity
      for (const [,y] of matched) {
        minY = Math.min(minY, y)
        maxY = Math.max(maxY, y)
      }
      return { taskId, pin:expectedPin, x, matched, count:matched.length,
        minY, maxY, summarySource:'coordinator' }
    }
    const report = await observationCandidate(handle)
    const check = checkCitations(snapshot, expectedPin, x, JSON.stringify(report.matched))
    if (!check.matches) throw Error('Incomplete or incorrect source citations')
    return { ...report, pin:expectedPin, x }
  }
  return Object.freeze({ handle, collect, viewPin })
}
