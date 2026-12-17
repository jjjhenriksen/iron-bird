import test from 'node:test'
import assert from 'node:assert/strict'
import { planFive } from './board.mjs'

const packet = { id:'review', projectId:'rig', revision:2, scope:'synthetic test stand', pin:'a'.repeat(64) }
const disciplines = ['aerospace','civil','electrical','mechanical','software']
const profiles = disciplines.map((discipline,i) => ({ discipline, kind:'agent', id:'seat'+i }))
const directory = new Map(profiles.map(({ id },i) => [id,'person'+i]))

test('shuffled profiles get five discipline questions on one pinned board', () => {
  const { board, assignments } = planFive(packet, profiles.toReversed(), directory)
  assert.equal(new Set(assignments.map(a => a.sessionId)).size, 5)
  const terms = [/flight envelope/, /foundation/, /fault-current/, /tolerance stack/, /regression test/]
  assert.deepEqual(assignments.map(({ pin, discipline, question, ...task },i) => {
    assert.equal(pin, packet.pin)
    assert.equal(task.revision, packet.revision)
    assert.equal(task.checkrideId, packet.id)
    assert.equal(task.reviewerId, profiles[i].id)
    assert.equal(discipline, disciplines[i])
    assert.match(question, terms[i])
    return task
  }), board.sessions)
  assert.throws(() => board.seal(assignments[0].sessionId, []), /receipt/)
})

test('no partial board for missing or substituted disciplines', () => {
  for (const p of profiles) {
    assert.throws(() => planFive(packet, profiles.filter(q => q !== p), directory), /five profiles/)
    for (const discipline of ['general', profiles.find(q => q !== p).discipline])
      assert.throws(() => planFive(packet, profiles.map(q => q === p ? { ...q, discipline } : q), directory), /discipline/)
  }
})

test('aliases, unknown principals and missing or malformed pins fail planning', () => {
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < i; j++)
      assert.throws(() => planFive(packet, profiles, new Map(directory).set(profiles[i].id, 'person'+j)), /duplicate principal/)
  }
  assert.throws(() => planFive(packet, profiles, new Map()), /nonblank/)
  for (const pin of [undefined, 'bad'])
    assert.throws(() => planFive({ ...packet, pin }, profiles, directory), /SHA-256/)
})
