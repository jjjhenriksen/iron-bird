import { join } from 'node:path'
import { tmpdir } from 'node:os'
import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { openBlackBox, memoryProvider, sqliteProvider } from './index.mjs'

const decision = (id, projectId = 'bench') => ({
  schemaVersion: 1, projectId, id, revision: 'B', type: 'decision',
  actor: 'engineer', timestamp: '2026-12-16T12:00-08:00', source: 'drawing B',
  payload: { text: 'Inspect S1', alternatives: ['Defer'], rationale: 'Changed drawing' },
})

function openCaseBox(t, createProvider) {
  const box = openBlackBox({ provider: createProvider() })
  t.after(() => box.close())
  return box
}

for (const create of [memoryProvider, () => sqliteProvider(':memory:')]) {
  test((create.name || 'sqlite') + ': reject impossible dates without importing a prefix', t => {
    const box = openCaseBox(t, create)
    const dated = (id, timestamp) => ({ ...decision(id), timestamp })
    const valid = [dated('a', '2000-02-29T00:15:00.123+14:00'), dated('b', '2024-02-29T23:55-08:00')]
    box.importJSON(JSON.stringify(valid))
    for (const timestamp of ['2026-02-30T13:00:00Z', '1900-02-29T00:00+01:00', '2024-04-31T23:59-07:00']) {
      const batch = [decision('prefix'), dated('bad', timestamp)]
      assert.throws(() => box.importJSON(JSON.stringify(batch)), TypeError)
      assert.equal(box.exportJSON('bench'), JSON.stringify(valid))
    }
  })

  test((create.name || 'sqlite') + ': atomic, isolated, ordered portable snapshots', t => {
    const box = openCaseBox(t, create)
    const a = decision('2')
    box.append(a)
    a.payload.text = 'edited'
    box.replay('bench')[0].payload.text = 'edited again'
    box.append(decision('1'))
    box.append(decision('1', 'other'))
    for (const bad of [decision('1'), decision('5', 'other'), { ...decision('3'), revision: 0 },
      { ...decision('3'), schemaVersion: 2 }, decision('4')]) {
      assert.throws(() => box.importJSON(JSON.stringify([decision('4'), bad])))
    }
    assert.throws(() => box.append({ ...decision('6'), extra: NaN }))
    assert.deepEqual(box.replay('bench'), [decision('2'), decision('1')])
    const copy = openBlackBox({ provider: memoryProvider() })
    copy.importJSON(box.exportJSON('bench'))
    assert.deepEqual(copy.replay('bench'), box.replay('bench'))
    copy.close()
    assert.throws(() => copy.replay('bench'))
  })
}

test('file default provider survives restart and blocks destructive SQL', t => {
  const dir = mkdtempSync(import.meta.dirname + '/black-box-test-')
  t.after(() => rmSync(dir, { recursive: true }))
  const path = dir + '/history.sqlite'
  const first = openBlackBox({ path })
  assert.equal(first.capabilities.durable, true)
  first.append(decision('1'))
  first.close()
  const db = new DatabaseSync(path)
  assert.throws(() => db.exec('DELETE FROM black_box'), /append only/)
  assert.throws(() => db.exec("UPDATE black_box SET body='{}'"), /append only/)
  db.close()
  const next = openBlackBox({ path })
  assert.deepEqual(next.replay('bench'), [decision('1')])
  next.close()
})

test('reject insufficient providers; stale writers cannot append', () => {
  assert.throws(() => openBlackBox({ provider: {} }))
  for (const p of [memoryProvider(), sqliteProvider(':memory:')]) {
    p.commit('bench', 0, [JSON.stringify(decision('1'))])
    assert.throws(() => p.commit('bench', 0, [JSON.stringify(decision('2'))]), /Concurrent/)
    assert.equal(p.read('bench').length, 1)
    p.close()
  }
})

test('temporary SQLite connections never advertise restart replay', () => {
  for (const path of ['', ':memory:', Buffer.from(':memory:'), 'file::memory:?cache=private',
    'file:bench?mode=memory']) {
    const first = openBlackBox({ path })
    try {
      first.append(decision('1'))
      assert.equal(first.capabilities.durable, false, String(path))
    } finally { first.close() }
    const next = openBlackBox({ path })
    try {
      assert.deepEqual(next.replay('bench'), [])
    } finally { next.close() }
  }
})

for (const mode of ['SQLite file', 'SQLite memory', 'memoryProvider']) {
  test(mode + ': demo capabilities match replay before and after close', t => {
    const durable = mode === 'SQLite file'
    let path = ':memory:'
    if (durable) {
      const dir = mkdtempSync(import.meta.dirname + '/black-box-test-')
      t.after(() => rmSync(dir, { recursive: true }))
      path = dir + '/history.sqlite'
    }
    const open = () => mode === 'memoryProvider'
      ? openBlackBox({ provider: memoryProvider() })
      : openBlackBox({ path })
    const events = [decision('2'), decision('1')]
    const box = open()
    try {
      assert.deepEqual(box.capabilities, {
        durable, appendOnly: true, atomicBatch: true, orderedReplay: true,
      })
      box.importJSON(JSON.stringify(events))
      box.append(decision('2', 'other'))
      const conflict = [decision('3'), { ...decision('2'), revision: 'C' }]
      assert.throws(() => box.importJSON(JSON.stringify(conflict)), /Duplicate event/)
      assert.deepEqual(box.replay('bench'), events)
      assert.deepEqual(box.replay('other'), [decision('2', 'other')])
    } finally { box.close() }
    const reopened = open()
    try {
      assert.deepEqual(reopened.replay('bench'), durable ? events : [])
      assert.deepEqual(reopened.replay('other'), durable ? [decision('2', 'other')] : [])
    } finally { reopened.close() }
  })
}

for (const create of [memoryProvider, () => sqliteProvider(':memory:')]) {
  test((create.name || 'sqlite') + ': retry only identical imported events', t => {
    const box = openCaseBox(t, create)
    const retry = (...events) => box.importOnceJSON(JSON.stringify(events))
    const a = decision('a')
    const b = decision('b')
    const changed = { ...a, payload:{ ...a.payload, text:'Changed' } }
    assert.throws(() => retry(a, changed), /Duplicate event/)
    assert.deepEqual(box.replay('bench'), [])
    assert.equal(retry(a, a), 1)
    assert.equal(retry(a), 0)
    assert.equal(retry(Object.fromEntries(Object.entries(a).reverse())), 0)
    assert.throws(() => box.importJSON(JSON.stringify([a])), /Duplicate event/)
    assert.throws(() => retry(b, changed), /Duplicate event/)
    assert.throws(() => retry(b, { ...a, source:'Other' }), /Duplicate event/)
    assert.deepEqual(box.replay('bench'), [a])
    assert.equal(retry(a, b), 1)
    assert.deepEqual(box.replay('bench'), [a,b])
  })
}

test('SQLite retry after lost acknowledgement preserves linked events across reopen', t => {
  const dir = mkdtempSync(join(tmpdir(), 'black-box-retry-'))
  t.after(() => rmSync(dir, { recursive:true, force:true }))
  const path = join(dir, 'history.db')
  const provider = sqliteProvider(path)
  const writer = openBlackBox({ provider: {
    ...provider,
    commit(...args) {
      provider.commit(...args)
      throw new Error('lost acknowledgement')
    },
  } })
  const finding = { ...decision('f'), type:'finding', payload:{ text:'Gap', injected:false } }
  const evidence = { ...decision('e'), type:'evidence', payload:{ text:'Reading', findingId:'f' } }
  const batch = JSON.stringify([finding, evidence])
  try {
    assert.throws(() => writer.importOnceJSON(batch), /lost acknowledgement/)
  } finally { writer.close() }

  const retry = openBlackBox({ path })
  try {
    assert.equal(retry.importOnceJSON(batch), 0)
    const changed = { ...evidence, payload:{ ...evidence.payload, text:'Different' } }
    assert.throws(() => retry.importOnceJSON(JSON.stringify([decision('new'), changed])), /Duplicate event/)
  } finally { retry.close() }

  const reopened = openBlackBox({ path })
  try {
    assert.equal(reopened.exportJSON('bench'), batch)
    assert.deepEqual(reopened.trace('bench', 'f').events, [finding, evidence])
  } finally { reopened.close() }
})
