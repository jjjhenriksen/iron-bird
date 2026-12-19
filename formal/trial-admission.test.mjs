import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { compareRecorded } from '../integration/trial-720.mjs'

// One synthetic representative per guard vector, not arbitrary JS inputs.
// Stable reconciliation results (even held stubs retain an observation to
// isolate the status guard), valid JSON, no scoring or authenticity claims.
const scope = { projectId: 'p', planId: 'plan', revision: 1, kind: 'simulation',
  specimen: 's', conditions: 'dry' }

async function observe(handoff, mask) {
  const fails = bit => Boolean(mask & (1 << bit))
  function trial(side) {
    const observation = { ...scope, runId: 'run', source: 'log' }
    if (side) {
      Object.keys(scope).forEach((key, i) => {
        if (fails(i + 2)) observation[key] = key === 'revision' ? 2 : 'other'
      })
      observation.runId = fails(8) ? ' run ' : 'second'
      observation.source = fails(9) ? ' log ' : 'other-log'
    }
    observation.reading = JSON.stringify({
      runId: fails(10 + 2 * side) ? 'stale' : observation.runId,
      source: fails(11 + 2 * side) ? 'stale' : observation.source,
      revision: side ? 'new' : 'old', results: []
    })
    return { status: fails(side) ? 'not-run' : 'recorded', observation }
  }
  const stand = { execute: async (_, details) => ({ details }) }
  let calls = 0
  const scorer = { execute: async () => { calls++; return 'compared' } }
  const result = await handoff(stand, scorer, { cases: [], rubricPin: 'a'.repeat(64) },
    trial(0), trial(1)).catch(error => {
    assert.ok(error instanceof TypeError)
    return 'refused'
  })
  return [calls, result]
}

test('recorded trial admission iff no guard fails over the 14-bit fixture domain', async () => {
  // Source at 350b8d1fe3c5bef1706bfe5b706fd42a69310b74. Recheck before repinning.
  const source = readFileSync(new URL('../integration/trial-720.mjs', import.meta.url), 'utf8')
  assert.equal(createHash('sha256').update(source).digest('hex'),
    '88a15636db3ab2b914e1a351f8b26020e1d4b91e87cf72d532e06cc779567376')
  for (let mask = 0; mask < 2 ** 14; mask++) {
    assert.deepEqual(await observe(compareRecorded, mask),
      mask === 0 ? [1, 'compared'] : [0, 'refused'], 'failure mask ' + mask)
  }

  // Omit one normalized identity comparison at a time, in memory only.
  for (const [key, bit] of [['runId', 8], ['source', 9]]) {
    const weakened = source.replace('a.' + key + '.trim() === b.' + key + '.trim()', 'false')
    assert.notEqual(weakened, source)
    const mutant = await import('data:text/javascript,' + encodeURIComponent(weakened))
    assert.deepEqual(await observe(mutant.compareRecorded, 1 << bit), [1, 'compared'])
  }
})
