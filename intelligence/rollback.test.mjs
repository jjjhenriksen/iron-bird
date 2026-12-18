import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { mkdtempSync, rmSync, appendFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { saveProfile } from './profile.mjs'
import { profileCandidate } from './promotion.mjs'
import { reviewerLane } from './rollback.mjs'

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'rollback-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const rows = ['spar', 'skin'].map(id => ({
    id, discipline: 'loads', confidence: 0.8, outcome: 'correct' }))
  const loss = [{ ...rows[0], outcome: 'wrong' }, rows[1]]
  function bundle(modelPin, data = rows) {
    const stage = { specialist: 'stress', modelPin, discipline: 'loads',
      evaluation: 'set', path: join(dir, modelPin) }
    const candidateId = profileCandidate(stage)
    const candidateHash = saveProfile(stage.path, stage, data)
    const principals = new Map()
    const signatures = new Map()
    const review = { candidateId, candidateHash, publicKey, principals,
      criteriaHash: 'a'.repeat(64), runId: modelPin }
    const stages = ['observe','propose','trial','verify','promote'].map(actor => {
      principals.set(actor, actor)
      const message = JSON.stringify(['iron-bird/checklist/v1', modelPin, candidateId,
        candidateHash, review.criteriaHash, actor, actor, actor, true])
      signatures.set(actor, sign(null, Buffer.from(message), privateKey))
      return { stage: actor, actor, evidenceId: actor, passed: true }
    })
    return { stage, report: { candidateId, target: 'review-checklist', stages }, review, signatures }
  }
  const active = bundle('v2')
  const window = (window, data) => {
    const path = join(dir, window)
    return { window, path, digest: saveProfile(path, active.stage, data) }
  }
  return { active, previous: bundle('v1'), other: bundle('v0'), weak: bundle('weak', loss),
    lane: prev => reviewerLane(active, prev, { critical: ['spar'], minimum: 2 }),
    before: window('before', rows), after: window('after', loss), stable: window('stable', rows) }
}

test('only future assignments revert and old evidence cannot re-enable v2', t => {
  const { lane, previous, before, after, stable } = setup(t)
  const route = lane(previous)
  const assigned = route.assign()
  assert.equal(route.evaluate(before, stable).status, 'unchanged')
  assert.equal(route.evaluate(before, after).status, 'reverted')
  assert.equal(route.assign().digest, previous.review.candidateHash)
  assert.equal(route.assign().modelPin, 'v1')
  assert.equal(assigned.modelPin, 'v2')
  assert.ok(Object.isFrozen(assigned))
  assert.throws(() => route.evaluate(before, stable), /already/)
})

test('missing, same, weak, unsigned or replaced predecessor pauses routing', t => {
  const { lane, active, previous, weak, before, after } = setup(t)
  function paused(prev) {
    const route = lane(prev)
    assert.equal(route.evaluate(before, after).status, 'paused')
    assert.equal(route.assign(), null)
  }
  for (const prev of [null, active, weak, { ...previous, signatures: new Map() }]) paused(prev)
  appendFileSync(previous.stage.path, ' ')
  paused(previous)
})

test('a different signed predecessor cannot be substituted after setup', t => {
  const { lane, previous, other, before, after } = setup(t)
  const route = lane(previous)
  assert.equal(lane(other).evaluate(before, after).status, 'reverted')
  Object.assign(previous, other)
  assert.equal(route.evaluate(before, after).status, 'paused')
  assert.equal(route.assign(), null)
})
