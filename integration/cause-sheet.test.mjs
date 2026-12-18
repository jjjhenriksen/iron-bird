import test from 'node:test'
import assert from 'node:assert/strict'
import { causeSheet } from './cause-sheet.mjs'

const claim = { projectId: 'synthetic', id: 'rotation', revision: 2 }
const pins = { ...claim, sources: new Map([['left', 1], ['right', 3]]) }
const base = { schemaVersion: 1, projectId: claim.projectId, claimId: claim.id, claimRevision: 2 }
const input = {
  test: { ...claim, schemaVersion: 1, synthetic: true, scope: 'A, joint J3',
    statement: 'Rotation preceded the opening' },
  accounts: [
    { ...base, id: 'left', revision: 1, status: 'sufficient', author: 'R1', source: 'Camera L',
      result: 'Rotation visible first', hypothesis: 'Twist initiated peeling', prediction: 'Rotation before gap' },
    { ...base, id: 'right', revision: 3, status: 'contradicted', author: 'R2', source: 'Camera R',
      result: 'Gap visible first', hypothesis: 'Separation allowed rotation', prediction: 'Gap before rotation' }
  ],
  check: { owner: 'Observer', observation: 'Compare first gap and rotation on synchronized frames' }
}

test('retain original accounts without finding a defect or running a check', () => {
  const imported = structuredClone(input)
  const sheet = causeSheet(imported, pins)
  imported.accounts[0].result = 'changed'
  assert.deepEqual(JSON.parse(JSON.stringify(sheet)), {
    test: input.test, accounts: input.accounts, status: 'disputed',
    nextCheck: { ...input.check, execution: 'not-run' }
  })
})

test('reject stale test, stale source, missing opposition and identical predictions', () => {
  assert.throws(() => causeSheet(input, { ...pins, revision: 3 }), /pinned synthetic/)
  for (const [patch, reason] of [
    [{ claimRevision: 1 }, /unrelated/], [{ revision: 2 }, /source revision/],
    [{ status: 'sufficient' }, /opposing/], [{ prediction: ' rotation before gap ' }, /distinct/]
  ]) {
    const changed = structuredClone(input)
    Object.assign(changed.accounts[1], patch)
    assert.throws(() => causeSheet(changed, pins), reason)
  }
})
