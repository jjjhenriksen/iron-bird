import test from 'node:test'
import assert from 'node:assert/strict'
import { reviewResidualRisk } from './residual-risk.mjs'

const scope = {
  projectId: 'synthetic-stick-bridge', revision: 1, specimen: 'A', adhesive: 'glue-1', cure: 'cured'
}
const hold = {
  ...scope, contractId: 'load', spanMm: 500, supports: 'simple', placement: 'midspan',
  kind: 'hold', author: 'Synthetic observer', source: 'Synthetic hold log',
  recordedAt: '2026-12-16T14:00:00Z', supervised: true, continuous: true,
  end: 'supported', minGrams: 20000, maxGrams: 20010, minMs: 60000, maxMs: 60100
}
const control = {
  ...scope, joint: 'J3', modeId: 'F1', id: 'C1', checkId: 'V1',
  owner: 'build lead', status: 'implemented'
}
const check = {
  ...scope, joint: 'J3', id: 'V1', controlId: 'C1', owner: 'independent verifier',
  status: 'passed', freshness: 'current', cureCompliant: true, noSeparationThroughout: true,
  recordedAt: hold.recordedAt, cureLog: 'Synthetic cure log', jointLog: 'Synthetic J3 log', hold
}

function expectOpen(c1, v1) {
  const result = reviewResidualRisk(c1, v1)
  assert.equal(result.reviewEligible, false)
  assert.equal(result.residualRisk, 'open')
  assert.equal(result.decision, 'pending')
  assert.equal(result.evidence, undefined)
}

test('#209 a current scoped pass permits owner review only', () => {
  const result = reviewResidualRisk(control, check)
  assert.equal(result.synthetic, true)
  assert.equal(result.reviewEligible, true)
  assert.equal(result.control.owner, 'build lead')
  assert.equal(result.check.owner, 'independent verifier')
  assert.deepEqual(result.evidence.observation, hold)
  assert.equal(result.residualRisk, 'open')
  assert.equal(result.decision, 'pending')
  assert.equal(result.signature, undefined)
})

test('#209 proposals, stale passes and supplied decisions never authorize review', () => {
  expectOpen(undefined, check)
  expectOpen(control, undefined)
  expectOpen({ ...control, status: 'proposed' }, check)
  for (const patch of [{ freshness: 'stale' }, { freshness: undefined }, { status: 'failed' },
    { status: 'open' }, { status: 'inconclusive' }, { decision: 'accepted' }, { stale: true }]) {
    expectOpen(control, { ...check, ...patch })
  }
})

test('#209 no substitution of owners, links, worksheet or build scope', () => {
  for (const record of [control, check]) {
    for (const key of Object.keys(record)) {
      const partial = { ...record }
      delete partial[key]
      if (record === control) expectOpen(partial, check)
      else expectOpen(control, partial)
    }
  }
  for (const patch of [{ projectId: 'stick-bridge' }, { revision: 'A' }, { specimen: 'B' },
    { adhesive: 'glue-2' }, { joint: 'J4' }, { owner: 'other' }, { id: 'other' }]) {
    expectOpen({ ...control, ...patch }, check)
    expectOpen(control, { ...check, ...patch })
  }
})

test('#209 a hold alone or detached cure and joint claims cannot establish V1', () => {
  expectOpen(control, hold)
  for (const patch of [{ cureLog: '' }, { jointLog: ' ' }, { cureCompliant: false },
    { noSeparationThroughout: false }, { recordedAt: '2026-12-16T12:00:00Z' }]) {
    expectOpen(control, { ...check, ...patch })
  }
  for (const patch of [{ specimen: 'B' }, { supervised: false }, { kind: 'photo' },
    { minMs: 59999 }, { end: 'lost-support', minMs: 50000, maxMs: 51000 }]) {
    expectOpen(control, { ...check, hold: { ...hold, ...patch } })
  }
})
