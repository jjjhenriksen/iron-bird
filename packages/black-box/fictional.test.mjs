import test from 'node:test'
import assert from 'node:assert/strict'
import { memoryProvider, openBlackBox } from './index.mjs'
import { exportIncident, replayIncident } from './fictional.mjs'

function incident(t, actor = 'PRIVATE-author') {
  const box = openBlackBox({ provider: memoryProvider() })
  t.after(() => box.close())
  const project = 'PRIVATE-project'
  const finding = 'PRIVATE-finding'
  const aliases = new Map()
  function append(type, fields, by = actor) {
    const id = 'PRIVATE-' + type
    aliases.set(id, 10 + aliases.size)
    box.append({
      schemaVersion: 1, projectId: project, revision: 'PRIVATE-version', id,
      source: 'PRIVATE-origin', timestamp: '2026-12-18T00:00:00Z', actor: by, type,
      payload: { text: 'PRIVATE-note', files: [{ filename: 'PRIVATE-image.png',
        metadata: { owner: 'PRIVATE-owner' } }], ...fields }
    })
  }
  append('finding', { injected: false })
  append('challenge', { findingId: finding })
  append('evidence', { findingId: finding }, 'PRIVATE-witness')
  append('dissent', { findingId: finding })
  append('disposition', { findingId: finding, evidenceIds: ['PRIVATE-evidence'], outcome: 'overturned' })
  return [box, project, finding, aliases]
}

test('repeat the synthetic decision with fictional links and identical bytes', t => {
  const args = incident(t)
  const [box, project, finding, aliases] = args
  const original = box.exportJSON(project)
  const first = exportIncident(...args)
  const second = exportIncident(box, project, finding, new Map([...aliases].reverse()))
  assert.deepEqual(first, second)
  assert.doesNotMatch(JSON.stringify(first), /PRIVATE|2026-12-18/)
  for (const file of [first, second]) {
    const trace = replayIncident(file, ...args)
    assert.equal(trace.disposition.payload.outcome, box.trace(project, finding).disposition.payload.outcome)
    assert.deepEqual(trace.evidence.map(e => e.id), ['event-12'])
    assert.deepEqual(trace.events.map(e => e.actor), ['role-1','role-1','role-2','role-1','role-1'])
    assert.deepEqual(trace.events.map(e => e.type), ['finding','challenge','evidence','dissent','disposition'])
  }
  assert.equal(box.exportJSON(project), original)
})

test('reject filename and nested leaks, broken citations and decision changes', t => {
  const args = incident(t)
  const file = exportIncident(...args)
  assert.throws(() => replayIncident({ ...file, filename: 'PRIVATE-image.png' }, ...args), /Unexpected/)
  for (const change of [{ files: [{ owner: 'PRIVATE-owner' }] }, { evidenceIds: ['event-11'] },
    { findingId: 'event-99' }, { outcome: 'upheld' }]) {
    const rows = JSON.parse(file.json)
    Object.assign(rows.at(-1).payload, change)
    assert.throws(() => replayIncident({ ...file, json: JSON.stringify(rows) }, ...args), /Unexpected/)
  }
})

test('reject incomplete, colliding or unbounded aliases and source name collisions', t => {
  const args = incident(t)
  const map = args[3]
  for (const value of [10, 'PRIVATE-owner', 0]) {
    map.set('PRIVATE-evidence', value)
    assert.throws(() => exportIncident(...args), /Invalid/)
  }
  map.delete('PRIVATE-evidence')
  assert.throws(() => exportIncident(...args), /Invalid/)
  const collision = incident(t, 'event-12')
  assert.throws(() => exportIncident(...collision), /collision/)
})
