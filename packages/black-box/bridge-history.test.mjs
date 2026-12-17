import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openBlackBox } from './index.mjs'
import { syntheticTrade } from './trade.mjs'
import { replayBridgeHistory } from './bridge-history.mjs'

const A = { projectId: 'synthetic-stick-bridge', revision: 1,
  specimen: 'A', adhesive: 'glue-1', cure: 'cured' }
const B = { ...A, specimen: 'B', adhesive: 'glue-2' }

function records({ projectId, revision, ...configuration }) {
  const base = { schemaVersion: 1, projectId, revision }
  const id = 'build-' + configuration.specimen
  const build = {
    ...base, id, type: 'finding', actor: 'Synthetic builder', source: 'Synthetic build log',
    timestamp: '2026-12-16T13:00:00Z',
    payload: { ...configuration, kind: 'bridge-build', text: 'As built', injected: false },
  }
  const hold = {
    ...base, id: 'hold-' + configuration.specimen, type: 'evidence',
    actor: 'Synthetic observer', source: 'Synthetic hold log', timestamp: '2026-12-16T14:00:00Z',
    payload: { ...configuration, kind: 'bridge-observation', findingId: id,
      text: 'Synthetic hold interval', minMs: 60000, maxMs: 60100 },
  }
  return [build, hold]
}

function reopen(t, ...events) {
  const dir = mkdtempSync(join(tmpdir(), 'bridge-history-'))
  const path = join(dir, 'history.sqlite')
  t.after(() => rmSync(dir, { recursive: true }))
  const writer = openBlackBox({ path })
  try { events.forEach(event => writer.append(event)) } finally { writer.close() }
  const reader = openBlackBox({ path })
  t.after(() => reader.close())
  return reader
}

test('reopen interleaved builds by configuration and source; never alias the trade project', t => {
  const trade = syntheticTrade()
  const [build, hold] = records(A)
  const [other, second] = records(B)
  const photo = { ...hold, id: 'photo', source: 'Synthetic camera',
    timestamp: '2026-12-16T13:30:00Z',
    payload: { ...hold.payload, text: 'Joint photograph', minMs: null, maxMs: null } }
  const reader = reopen(t, trade, build, other, second, hold, photo)
  const history = replayBridgeHistory(reader, A)
  assert.deepEqual(history, [build, photo, hold].map(event => ({ event, predatesBuild: false })))
  assert.deepEqual(replayBridgeHistory(reader, { ...A, source: hold.source }).map(r => r.event),
    [build, hold])
  assert.deepEqual(replayBridgeHistory(reader, B).map(r => r.event), [other, second])
  assert.deepEqual(reader.replay(trade.projectId), [trade])
  for (const change of [{ projectId: trade.projectId }, { revision: 'A' }, { adhesive: 'glue-2' },
    { cure: 'wet' }, { specimen: '' }, { source: ' ' }]) {
    assert.throws(() => replayBridgeHistory(reader, { ...A, ...change }), /Specify|exactly one/)
  }
})

test('flag an earlier instant even when its local clock reads later', t => {
  const [build, hold] = records(A)
  hold.timestamp = '2026-12-16T14:30:00+02:00'
  const reader = reopen(t, build, hold)
  assert.deepEqual(replayBridgeHistory(reader, A), [
    { event: hold, predatesBuild: true }, { event: build, predatesBuild: false },
  ])
})

test('reject duplicate build scopes and contradictory references from either side', t => {
  const [build, hold] = records(A)
  const duplicate = reopen(t, build, { ...build, id: 'another' }, hold)
  assert.throws(() => replayBridgeHistory(duplicate, A), /exactly one/)
  const [other] = records(B)
  hold.payload.findingId = other.id
  const reader = reopen(t, build, other, hold)
  for (const scope of [A, B]) {
    assert.throws(() => replayBridgeHistory(reader, scope), /conflicts/)
  }
})
