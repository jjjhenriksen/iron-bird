import test from 'node:test'
import assert from 'node:assert/strict'
import { preflightDuties, preflightRelease } from './duties.mjs'

const bridge = Object.freeze({ design:'draft', safety:'guard', verification:'check' })
const directory = new Map([
  ['draft','A'], ['guard','B'], ['check','C'], ['later-session','A']
])

test('CR-003: three distinct principals establish separation only', () => {
  const before = new Map(directory)
  assert.deepEqual(preflightDuties(bridge, directory), { separated:true })
  assert.deepEqual(directory, before)
})

test('designer cannot return as verifier under another session or self-declared principal', () => {
  const attempt = { ...bridge, verification:'later-session', principalByActor:new Map([['later-session','D']]) }
  assert.throws(() => preflightDuties(attempt, directory), /distinct principals/)
})

test('reject all pairwise collisions, including different actors mapped to one principal', () => {
  for (const [a,b] of [['design','safety'], ['design','verification'], ['safety','verification']]) {
    assert.throws(() => preflightDuties({ ...bridge, [b]:bridge[a] }, directory), /distinct principals/)
    const collision = new Map(directory).set(bridge[b], directory.get(bridge[a]))
    assert.throws(() => preflightDuties(bridge, collision), /distinct principals/)
  }
})

test('no fallback to actor labels, inherited assignments or missing principals', () => {
  assert.throws(() => preflightDuties(bridge), /principal map/)
  assert.throws(() => preflightDuties(Object.create(bridge), directory))
  for (const [role, actor] of Object.entries(bridge)) {
    const incomplete = new Map(directory)
    incomplete.delete(actor)
    assert.throws(() => preflightDuties(bridge, incomplete))
    assert.throws(() => preflightDuties({ ...bridge, [role]:'unknown' }, directory))
    for (const value of [undefined, null, ' ', ' A', 1, {}]) {
      assert.throws(() => preflightDuties({ ...bridge, [role]:value }, directory))
      assert.throws(() => preflightDuties(bridge, new Map(directory).set(actor, value)))
    }
  }
})

const authors = new Map([['wing',['guard','draft']], ['tail',['check']]])

test('release separation follows every designer across sessions, scoped to one item', () => {
  for (const candidate of ['guard','draft','later-session'])
    assert.throws(() => preflightRelease('wing', candidate, authors, directory), /distinct principals/)
  assert.deepEqual(preflightRelease('wing', 'check', authors, directory), { separated:true })
  assert.throws(() => preflightRelease('tail', 'check', authors, directory), /distinct principals/)
})

test('release separation fails closed on unresolved identities or attribution', () => {
  assert.throws(() => preflightRelease('wing', 'unknown', authors, directory))
  assert.throws(() => preflightRelease('unknown', 'check', authors, directory))
  for (const list of [[], ['guard','unknown'], ['draft '], 'draft'])
    assert.throws(() => preflightRelease('wing', 'check', new Map([['wing',list]]), directory))
  for (const actor of ['draft','check'])
    assert.throws(() => preflightRelease('wing', 'check', authors, new Map(directory).set(actor,' ')))
})
