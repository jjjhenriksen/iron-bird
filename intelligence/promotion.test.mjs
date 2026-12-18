import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { mkdtempSync, renameSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { saveProfile } from './profile.mjs'
import { approvedProfile, profileCandidate } from './promotion.mjs'

function fixture(t, self = false) {
  const dir = mkdtempSync(join(tmpdir(), 'stage-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const stage = { path: join(dir, 'profile'), specialist: 'loads', modelPin: 'fixture@1',
    evaluation: 'set-1', discipline: 'mechanical' }
  const row = { id: 'spar', discipline: stage.discipline, outcome: 'correct', confidence: 0.9 }
  const candidateHash = saveProfile(stage.path, stage, [row])
  const candidateId = profileCandidate(stage)
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const principals = new Map()
  const signatures = new Map()
  const review = { candidateId, candidateHash, criteriaHash: 'a'.repeat(64),
    runId: 'run-1', principals, publicKey }
  const stages = ['observe', 'propose', 'trial', 'verify', 'promote'].map(name => {
    const actor = name + '-alias'
    const principal = self && name === 'promote' ? 'propose' : name
    principals.set(actor, principal)
    const evidenceId = name + '-receipt'
    const message = JSON.stringify(['iron-bird/checklist/v1', review.runId, candidateId,
      candidateHash, review.criteriaHash, name, principal, evidenceId, true])
    signatures.set(evidenceId, sign(null, Buffer.from(message), privateKey))
    return { stage: name, actor, evidenceId, passed: true }
  })
  const report = { target: 'review-checklist', candidateId, stages }
  return { stage, row, review, check: () => approvedProfile(stage, report, review, signatures) }
}

test('approval binds bytes, not a path, model label or aggregate score', t => {
  const { stage, row, review, check } = fixture(t)
  const decision = check()
  assert.equal(decision.digest, review.candidateHash)
  assert.ok(Object.isFrozen(decision))
  const next = stage.path + '.next'
  const digest = saveProfile(next, stage, [{ ...row, confidence: 0.8 }])
  renameSync(next, stage.path)
  assert.throws(check, /Changed profile evidence/)
  review.candidateHash = digest
  assert.equal(check(), null)
})

test('signed self-approval and scope changes do not transfer approval', t => {
  assert.equal(fixture(t, true).check(), null)
  const { stage, check } = fixture(t)
  for (const key of ['discipline', 'modelPin', 'evaluation', 'specialist']) {
    const old = stage[key]
    stage[key] = 'replacement'
    assert.equal(check(), null)
    stage[key] = old
  }
})
