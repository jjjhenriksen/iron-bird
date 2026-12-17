import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openBlackBox, memoryProvider } from '../packages/black-box/index.mjs'
import { serviceDecisions, retirementTrace } from './service.mjs'

test('retirement preserves earlier decisions and alternatives across SQLite reopen', t => {
  const root = mkdtempSync(join(tmpdir(), 'shuttle-'))
  t.after(() => rmSync(root, { recursive: true }))
  const path = join(root, 'history.db')
  const events = serviceDecisions()
  const box = openBlackBox({ path })
  for (const event of events.slice(0, -1)) box.append(event)
  const earlier = box.replay(events[0].projectId)
  assert.throws(() => retirementTrace(box), /Incomplete/)
  box.append(events.at(-1))
  box.close()
  const reopened = openBlackBox({ path })
  t.after(() => reopened.close())
  const trace = retirementTrace(reopened)
  assert.deepEqual(trace.map(e => e.id),
    ['need', 'design', 'production', 'operation', 'maintenance', 'retirement'])
  assert.deepEqual(trace.slice(0, -1), earlier)
  assert.deepEqual(trace, events)
})

test('a retirement entry cannot hide missing maintenance or a broken link', () => {
  const events = serviceDecisions()
  const broken = structuredClone(events)
  broken.at(-1).payload.previous = 'operation'
  for (const rows of [events.filter(e => e.id !== 'maintenance'), broken]) {
    const box = openBlackBox({ provider: memoryProvider() })
    for (const event of rows) box.append(event)
    assert.throws(() => retirementTrace(box), /Incomplete or disconnected/)
    box.close()
  }
})
