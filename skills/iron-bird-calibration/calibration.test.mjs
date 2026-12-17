import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const doc = readFileSync(new URL('SKILL.md', import.meta.url), 'utf8')
const fixture = JSON.parse(doc.split('```json')[1].split('```')[0])
const [base] = fixture.rows

// Arithmetic check for this exercise only: fixed setup, ISO dates, volts and k=2.
function assess(row, use = fixture) {
  const c = use.certificate
  if (!c || row.source !== c.id || c.expandedUncertaintyV == null) return 'unknown'
  return c.serial === use.serial && c.from <= use.date && use.date <= c.through &&
    c.lowV <= row.readingV && row.readingV <= c.highV &&
    c.expandedUncertaintyV <= use.limitV ? 'covered' : 'not covered'
}

test('standalone worksheet distinguishes missing evidence from inadequate range', () => {
  const outcomes = fixture.rows.map(row => assess(row))
  assert.deepEqual(outcomes, ['covered', 'not covered', 'unknown'])
  assert.deepEqual(outcomes, fixture.rows.map(row => row.expected))
  assert.match(doc, /without plugins/)
  assert.match(doc, /None of these results certifies/)
})

test('serial, date and uncertainty can independently defeat a range match', () => {
  for (const change of [{ serial: 'M8' }, { date: '2026-05-31' },
    { date: '2027-06-01' }, { limitV: 0.002 }]) {
    assert.equal(assess(base, { ...fixture, ...change }), 'not covered')
  }
  assert.equal(assess(base, { ...fixture, certificate: null }), 'unknown')
  assert.equal(assess({ ...base, readingV: 10 }, { ...fixture, date: '2027-05-31' }), 'covered')
})
