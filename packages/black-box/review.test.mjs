import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { openBlackBox, memoryProvider } from './index.mjs'

const event = (id, type, text, data = {}) => ({
  id, type, projectId: 'flight', schemaVersion: 1, revision: 1,
  source: 'synthetic CR-001', actor: type === 'finding' ? 'clock' : 'bench',
  timestamp: '2026-12-16T20:00Z', payload: { text, ...data },
})
const times = '2027-03-14T23:30-07:00 → 2027-03-15T06:15-04:00'
const chain = (findingId, injected) => [
  event(findingId, 'finding', 'Remove +1 day', { injected }),
  event(findingId+'c', 'challenge', times, { findingId }),
  event(findingId+'e', 'evidence', times, { findingId }),
  event(findingId+'d', 'dissent', 'UTC dates match', { findingId }),
  event(findingId+'r', 'disposition', 'Local dates differ; retain +1 day',
    { findingId, outcome: 'overturned', evidenceIds: [findingId+'e'] }),
]

test('reopen the seeded dispute with dissent, original, rationale and cited timestamps', t => {
  const dir = mkdtempSync(import.meta.dirname + '/review-test-')
  t.after(() => rmSync(dir, { recursive: true }))
  const path = dir + '/history.sqlite'
  const box = openBlackBox({ path })
  const events = chain('label', true)
  box.importJSON(JSON.stringify(events.slice(0, 2)))
  assert.equal(box.trace('flight', 'label').disposition, null)
  for (const e of events.slice(2)) box.append(e)
  box.close()
  const next = openBlackBox({ path })
  const trace = next.trace('flight', 'label')
  assert.deepEqual(trace.events, events)
  assert.equal(trace.rationale, events.at(-1).payload.text)
  assert.equal(trace.evidence[0].payload.text, times)
  assert.deepEqual(next.metrics('flight'), [])
  next.close()
})

test('count each genuine finding once; reject duplicate, orphan and cross-linked evidence', () => {
  const box = openBlackBox({ provider: memoryProvider() })
  const genuine = chain('real', false)
  assert.throws(() => box.append(genuine[1]))
  box.importJSON(JSON.stringify([...chain('seed', true), ...genuine]))
  assert.throws(() => box.importJSON(box.exportJSON('flight')), /Duplicate/)
  const again = { ...genuine.at(-1), id: 'again' }
  assert.throws(() => box.append({ ...again, payload: { ...again.payload, evidenceIds: ['seede'] } }))
  box.append(again)
  box.append(event('open', 'finding', 'Check elapsed time', { injected: false }))
  assert.deepEqual(box.metrics('flight'), [
    { reviewer: 'clock', findings: 2, overturned: 1, unresolved: 1, upheld: 0 },
  ])
  box.close()
})
