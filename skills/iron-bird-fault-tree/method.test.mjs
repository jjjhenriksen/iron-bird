import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const doc = readFileSync(new URL('SKILL.md', import.meta.url), 'utf8')
const row = JSON.parse(doc.split('```json')[1].split('```')[0])

test('portable worksheet preserves scope, limits and next decision', () => {
  assert.equal(row.schemaVersion, 1)
  assert.equal(row.synthetic, true)
  assert.ok(row.id && row.projectId && row.revision && row.source && row.dissent && row.next)
  assert.deepEqual(JSON.parse(JSON.stringify(row)), row)
})

function loss({ cuts, failed }) {
  const states = cuts.map(set => set.some(k => failed[k] === false) ? false :
    set.every(k => failed[k] === true) ? true : null)
  return states.includes(true) ? true : states.includes(null) ? null : false
}

test('unknown right path is not evidence of survival or failure', () => {
  assert.equal(loss(row), null)
  assert.equal(row.result, null)
})

test('every fully specified state matches the load-path sketch', () => {
  for (const bearing of [true, false])
    for (const left of [true, false])
      for (const right of [true, false])
        assert.equal(loss({ ...row, failed: { bearing, left, right } }),
          bearing || (left && right))
})
