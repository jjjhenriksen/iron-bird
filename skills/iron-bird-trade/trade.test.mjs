import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const sheet = readFileSync(new URL('SKILL.md', import.meta.url), 'utf8')
const rows = sheet.split('\n').filter(line => /^\| [ABC] \|/.test(line))
  .map(line => line.split('|').slice(1, -1).map(cell => cell.trim()))

function score([, kg, minutes], w) {
  if (kg === 'unknown' || minutes === 'unknown') return 'unranked'
  return w * (10 - Number(kg)) + (1 - w) * (20 - Number(minutes)) / 2
}

test('printed rankings reverse at equal weights and preserve all options', () => {
  assert.deepEqual(rows.map(row => row[0]), ['A', 'B', 'C'])
  for (const row of rows) {
    assert.deepEqual([0.75, 0.25].map(w => String(score(row, w))), row.slice(5))
  }
  for (const w of [0.25, 0.49, 0.5, 0.51, 0.75]) {
    assert.equal(Math.sign(score(rows[0], w) - score(rows[1], w)), Math.sign(w - 0.5))
  }
  assert.equal(score(rows[0], 0.5), 5.5)
})

test('unknown setup is not the same as zero setup', () => {
  assert.equal(score(rows[2], 0.75), 'unranked')
  assert.equal(score(['C', '3', '0'], 0.75), 7.75)
})
