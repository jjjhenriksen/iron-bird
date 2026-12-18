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

test('only unaffected in-date fixture evidence survives', () => {
  assert.notEqual(row.history.part, row.replacement.part)
  assert.deepEqual(row.stale.sort(), ['cost', 'load', 'mass', 'mitigation'])
  assert.ok(row.fixture.unchanged && row.asOf < row.fixture.validUntil)
})

test('inspection cannot substitute for a new hold', () => {
  assert.match(row.analysis, /USD 15/)
  assert.match(row.inspection, /cure.*500 g/)
  assert.match(row.retest, /B.*20 kg.*60 s/)
  assert.match(row.history.load, /passed/)
  assert.equal(row.replacement.status, 'Not run')
})
