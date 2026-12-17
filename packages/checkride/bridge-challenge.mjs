import { createCheckride } from './index.mjs'
import { nonblank, requireThat } from './policy.mjs'

// Synthetic CR-003 only. The trade is a source, not a hold observation.
const target = {
  projectId:'synthetic-stick-bridge', revision:1, specimen:'A', adhesive:'glue-1', cure:'cured'
}
const trade = {
  projectId:'stick-bridge', revision:'A', id:'truss-selection', timestamp:'2026-12-16T12:00Z',
  chosen:'Warren', assumption:'Fully cured joints'
}

// Actor is the fixture coordinator's identity, not a role claimed in direction.
export function bridgeChallenge(actor, direction) {
  requireThat(actor === 'student', 'student direction required')
  requireThat(Object.entries(target).every(([key, value]) =>
    Object.hasOwn(direction, key) && direction[key] === value), 'wrong bridge scope')
  const nextCheck = nonblank(direction.nextCheck)
  const required = ['structures','materials']
  const board = createCheckride({
    schemaVersion:1, id:'bridge-joints', projectId:target.projectId, revision:target.revision,
    scope:'Specimen A / glue-1 / cured', reviewers:required.map(id => ({ id, kind:'agent' }))
  }, { required })
  const [structures, materials] = board.sessions
  const finding = 'joint-strength'
  board.seal(structures.sessionId, [{ id:finding,
    text:'The Warren forecast assumes fully cured joints; joint strength remains unverified.' }])
  board.seal(materials.sessionId, [])
  board.reveal()
  const challengeId = board.challenge(finding, actor,
    'Does a cured label establish joint strength? Next check: ' + nextCheck)
  board.beginVerification()
  board.evidence(finding, actor, 'Assumption and student direction, not a test result', {
    schemaVersion:1, id:'bridge-direction', ...target, trade:{ ...trade }, challengeId, nextCheck
  })
  board.verify(finding, 'verifier', 'disputed', 'Cure state alone does not demonstrate strength.',
    [], { nextEvidence:nextCheck })
  board.dissent(finding, 'materials',
    'Retain the fully cured assumption for comparing forecasts, not for accepting a load claim.')
  return board.report()
}
