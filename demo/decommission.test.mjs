import test from 'node:test'
import assert from 'node:assert/strict'
import { openBlackBox, memoryProvider } from '../packages/black-box/index.mjs'
import { quarantineRegister } from '../packages/core/quarantine.mjs'
import { serviceDecisions } from './service.mjs'
import { retireDisplay } from './decommission.mjs'

const removed = { specimenId: 'display-0', slot: 'front', installedAt: 1, removedAt: 4 }
function setup(t) {
  const box = openBlackBox({ provider: memoryProvider() })
  t.after(() => box.close())
  const prior = serviceDecisions().slice(0, -1)
  for (const event of prior) box.append(event)
  const design = { schemaVersion: 1, projectId: prior[0].projectId, id: 'display', revision: 1 }
  const requirement = { ...design, id: 'width', method: 'measurement' }
  const actor = {}
  const q = quarantineRegister(design, [requirement], [{ design, requirement,
    method: requirement.method, instrument: 'gauge', samplingRule: 'all' }], actor)
  const retire = history => retireDisplay(box, q, history, 0, 4)
  return { q, actor, retire, unchanged: () => assert.deepEqual(box.replay(design.projectId), prior) }
}

test('sibling clearance and partial resolution cannot retire; final disposition preserves history', t => {
  const { q, actor, retire, unchanged } = setup(t)
  q.fail(1, 'other', 'width')
  q.dispose(actor, 1, 'other', 'accept', 'waiver')
  assert.throws(() => retire([removed]), /disposition/)
  q.fail(0, 'A', 'width')
  q.fail(0, 'B', 'width')
  q.dispose(actor, 0, 'A', 'accept', 'waiver')
  assert.throws(() => retire([removed]), /disposition/)
  unchanged()
  q.dispose(actor, 0, 'B', 'reject', 'scrap')
  const trace = retire([removed])
  assert.deepEqual(trace.slice(0, -1), serviceDecisions().slice(0, -1))
  assert.deepEqual(trace.at(-1).payload.unit, { specimenId: 'display-0', at: 4,
    intervals: [removed], state: q.state(0) })
  assert.throws(() => retire([removed]), /prior/)
})

test('no removal, later removal or reinstallation in another slot prevents retirement', t => {
  const { q, actor, retire, unchanged } = setup(t)
  q.fail(0, 'A', 'width')
  q.dispose(actor, 0, 'A', 'accept', 'waiver')
  for (const rows of [[], [{ ...removed, removedAt: 5 }],
    [removed, { ...removed, slot: 'rear', installedAt: 4, removedAt: null }]]) {
    assert.throws(() => retire(rows), /removal/)
    unchanged()
  }
})
