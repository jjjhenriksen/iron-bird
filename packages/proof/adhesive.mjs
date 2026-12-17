import { envelope, invalidate } from './records.mjs'

// CR-003 step 10. Supplied synthetic history, not a test runner.
export function adhesiveDemo() {
  const projectId = 'synthetic-stick-bridge'
  const adhesive = { id: 'adhesive', revision: 'glue-1' }
  const fixture = { id: 'fixture', revision: 1 }
  const substitution = { projectId, id: adhesive.id, revision: 'glue-2' }

  function prior(id, reason, dependencies = [adhesive]) {
    return {
      ...envelope(projectId, id, 1), author: 'Synthetic observer',
      source: 'CR-003 synthetic log', recordedAt: '2026-05-01T12:00:00Z',
      scope: 'specimen A', status: 'accepted', reason, dependencies
    }
  }

  const history = [
    prior('load', 'Cured joints sustained 20 kg for the agreed 60 s under supervision.', [adhesive, fixture]),
    prior('mitigation', 'Cure control checked; no joint separation observed during the hold.'),
    prior('mass', '480 g including cured adhesive, below 500 g.'),
    prior('cost', 'Materials including adhesive totaled $14, below $15.'),
    {
      ...prior('calibration', 'Fixture calibration current.', [fixture]),
      scope: 'fixture', validUntil: '2026-06-01T00:00:00Z'
    }
  ]
  const actions = {
    load: 'Request a new supervised load observation for B.',
    mitigation: 'Reopen the joint separation control; request supervised cure and joint checks for B.',
    mass: 'Reweigh B including the replacement adhesive.',
    cost: 'Recalculate materials cost using the replacement adhesive price and quantity.'
  }
  const reliance = invalidate(structuredClone(history), [substitution])
  return {
    history,
    review: {
      build: 'B', asOf: '2026-05-02T12:00:00Z', substitution, reliance,
      requests: reliance.filter(item => item.status === 'stale').map(item => ({
        check: item.id, action: actions[item.id], status: 'requested'
      }))
    }
  }
}
