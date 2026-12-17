import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openBlackBox } from './index.mjs'
import { replayTrade, syntheticTrade } from './trade.mjs'

function reopen(t, ...events) {
  const dir = mkdtempSync(join(tmpdir(), 'trade-test-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const path = join(dir, 'history.sqlite')
  const writer = openBlackBox({ path })
  try { events.forEach(event => writer.append(event)) } finally { writer.close() }
  const reader = openBlackBox({ path })
  t.after(() => reader.close())
  return reader
}

test('reopen both truss forecasts, assumptions and the original reason despite a later choice', t => {
  const original = syntheticTrade()
  const later = syntheticTrade()
  later.id = 'reconsider'
  later.revision = 'B'
  later.payload.chosen = 'Pratt'
  later.payload.rationale = 'Prefer the higher predicted capacity.'
  const reader = reopen(t, original, later)
  assert.deepEqual(replayTrade(reader, original.projectId, original.id),
    { decision: original, chosen: 'Warren', rejected: 'Pratt' })
  assert.deepEqual(replayTrade(reader, later.projectId, later.id),
    { decision: later, chosen: 'Pratt', rejected: 'Warren' })
  assert.throws(() => replayTrade(reader, 'other', original.id), /not found/)
})

test('incomplete comparisons remain incomplete after SQLite replay', t => {
  const cases = [
    p => p.alternatives.shift(),
    p => { p.alternatives[0] = 'Warren' },
    p => { p.chosen = 'Howe' },
    p => p.forecasts.shift(),
    p => { p.forecasts[0].truss = 'Warren' },
    p => { p.forecasts[1].kind = 'measurement' },
    p => { p.assumptions = [] },
    ...['massG', 'loadKg', 'costUSD'].map(key => p => delete p.forecasts[0][key]),
  ]
  const events = cases.map((change, i) => {
    const event = syntheticTrade()
    event.id = 'partial-' + i
    change(event.payload)
    return event
  })
  const reader = reopen(t, ...events)
  for (const event of events) {
    assert.throws(() => replayTrade(reader, event.projectId, event.id), TypeError, event.id)
  }
})
