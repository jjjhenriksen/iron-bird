import test from 'node:test'
import assert from 'node:assert/strict'
import { projectPlanner } from './conversation-plan.mjs'

const pins = { projectId: 'example', id: 'fixture', revision: 3 }
const start = () => projectPlanner({ ...pins, threshold: 10 })
function preview(turn, edits = {}) {
  const settings = { ...pins, schemaVersion: 1, name: 'Bridge', ...edits }
  return turn('preview ' + JSON.stringify(settings)).text.split('/project ')[1]
}

test('plan only from this conversation’s confirmed export', () => {
  const turn = start()
  const token = preview(turn)
  assert.equal(turn('plan manual').depth, undefined)
  const other = start()
  other(token)
  assert.equal(other('plan milestone').depth, undefined)
  assert.deepEqual(turn(token).next, ['plan manual', 'plan milestone'])
  const plan = turn('plan manual')
  assert.equal(plan.depth, 'standard')
  assert.match(plan.text, /example.*fixture.*revision.*3.*\n.*Not run/)
  assert.deepEqual(plan.reasons, ['manual'])
  assert.equal(turn('plan milestone').depth, 'deep')
  turn('preview {"threshold":1}')
  assert.equal(turn('plan manual').depth, undefined)
})

test('reject scope drift, unsupported actions and replay', () => {
  for (const edit of [{ projectId: 'other' }, { id: 'other' }, { revision: 2 }]) {
    const turn = start()
    assert.match(turn(preview(turn, edit)).text, /Scope mismatch/)
    assert.equal(turn('plan manual').depth, undefined)
  }
  const turn = start()
  const token = preview(turn)
  turn(token)
  assert.equal(turn('plan merge').depth, undefined)
  assert.equal(turn(token).next, undefined)
  assert.equal(turn('plan manual').depth, undefined)
})
