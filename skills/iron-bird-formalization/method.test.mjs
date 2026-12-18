import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const doc = readFileSync(new URL('./SKILL.md', import.meta.url), 'utf8')
const row = JSON.parse(doc.split('```json')[1].split('```')[0])

test('standalone record retains scope and next decision', () => {
  assert.match(doc, /without plugins/)
  assert.equal(row.synthetic, true)
  assert.equal(row.projectId, 'synthetic-stick-bridge')
  assert.ok(row.revision && row.id && row.source && row.next)
})

test('four routes separate deduction, exploration, observation and discretion', () => {
  assert.match(row.routes.proof, /All accepted/)
  assert.match(row.routes.modelCheck, /up to four/)
  assert.match(row.routes.measurement, /20 kg/)
  assert.match(row.routes.humanJudgment, /risk acceptable/)
})

test('stale acceptance violates the starter invariant', () => {
  assert.equal(row.invariant.model, 'M@1')
  assert.equal(row.invariant.predicate, 'accepted implies evidenceRev = buildRev')
  const holds = (accepted, evidenceRev, buildRev) => !accepted || evidenceRev === buildRev
  assert.ok(holds(true, 'A', 'A'))
  assert.ok(holds(false, 'A', 'B'))
  assert.ok(!holds(true, 'A', 'B'))
  assert.equal(row.invariant.status, 'Not proved')
})
