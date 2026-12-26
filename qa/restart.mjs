import { dirname, join } from 'node:path'
import { linkSync, mkdtempDisposableSync } from 'node:fs'
import { existsSync, lstatSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import assert from 'node:assert/strict'
import { sqliteStore } from '../packages/core/storage.mjs'
import { openBlackBox } from '../packages/black-box/index.mjs'
import { inspectionContract, inspect, invalidate } from '../packages/proof/index.mjs'

const projectId = 'synthetic-restart'
const base = { schemaVersion: 1, projectId }
function project(revision) {
  const drawing = revision === 1 ? 'B' : 'C'
  return { ...base, id: 'trial', revision, name: 'Synthetic bore',
    claims: [], dependencies: [], evidence: [],
    configurations: [{ ...base, id: 'build', revision: drawing, specimenId: 'S1',
      designRevision: drawing, asBuilt: drawing, conditions: '21 C' }] }
}

function measure({ revision, configurations: [config] }) {
  const { specimenId, designRevision, asBuilt, conditions } = config
  const scope = { specimenId, designRevision, asBuilt, conditions, dimension: 'width' }
  const contract = inspectionContract(projectId, revision, { ...scope, nominal: 10, tolerance: 0.05 })
  const observation = { ...base, ...scope, revision, id: 'm' + revision, unit: 'mm',
    source: 'bench', author: 'fixture', recordedAt: '2026-12-01T12:0' + revision + ':00Z',
    value: revision === 1 ? 10.1 : 10, expandedUncertainty: 0.01 }
  return { contract, observation, result: inspect(contract, observation) }
}

function event(id, revision, type, text, fields) {
  return { ...base, id, revision, actor: 'fixture', source: 'synthetic',
    timestamp: '2026-12-01T12:0' + revision + ':00Z', type, payload: { text, ...fields } }
}

export function phase(path, action, expectedEvents) {
  if (action === 'start' && !existsSync(path)) {
    const staging = mkdtempDisposableSync(join(dirname(path), '.initial-'))
    try {
      const file = join(staging.path, 'new.sqlite')
      sqliteStore(file).close()
      openBlackBox({ path: file }).close()
      pinStart(file)
      assert.equal(readStart(file).step, 0)
      linkSync(file, path)
    } finally { staging.remove() }
  }
  // Inspect existing fixtures before either adapter can initialize missing schema.
  if (action === 'start') {
    const file = lstatSync(path)
    assert.ok(file.isFile() && file.size > 0, 'Restore the original fixture before retrying')
  }
  const prior = action === 'start' ? readStart(path) : null
  if (prior?.step === 3) return prior.prefix
  const store = sqliteStore(path)
  const box = openBlackBox({ path })
  try {
    const first = project(1)
    const second = project(2)
    if (action === 'start') {
      const { prefix, step } = prior
      if (step === 0) store.write(first, 0)
      for (const row of prefix.slice(Math.max(0, step - 1))) assert.equal(box.append(row), 1)
      assert.deepEqual(readStart(path), { prefix, step: 3 })
      return prefix
    }
    const head = store.read(projectId, 'trial')
    const advanced = action === 'replay' || (action === 'resume' && head?.revision === 2)
    const expected = advanced ? [first, second] : [first]
    assert.deepEqual(store.events(projectId), expected.map((manifest, i) => ({ sequence: i + 1, manifest })))
    assert.deepEqual(head, expected.at(-1))
    const history = box.replay(projectId)
    if (action === 'replay') {
      assert.deepEqual(history, expectedEvents, 'revision history changed')
      assert.deepEqual(box.trace(projectId, 'defect').events, expectedEvents)
      return
    }
    assert.equal(action, 'resume')
    const prefix = expectedEvents
    assert.deepEqual(history.slice(0, prefix.length), prefix, 'dispute history changed')
    assert.ok(prefix.length >= 2 && prefix[0].id === 'defect' && prefix[0].type === 'finding' &&
      prefix[1].id === 'dispute' && prefix[1].type === 'challenge')
    for (const [i, row] of prefix.entries()) {
      assert.equal(row.projectId, projectId)
      assert.equal(row.revision, 1)
      if (i > 0) assert.equal(row.payload.findingId, 'defect')
      if (i > 1) assert.equal(row.type, 'dissent')
    }
    if (!advanced) assert.deepEqual(history, prefix, 'unexpected events before correction')
    const planned = correctionPlan(path, prefix, second, advanced)
    assert.deepEqual(history, planned.slice(0, history.length), 'revision history changed')
    if (!advanced) store.write(second, 1)
    for (const row of planned.slice(history.length)) assert.equal(box.append(row), 1)
    assert.deepEqual(box.replay(projectId), planned, 'revision history changed')
    return planned
  } finally {
    box.close()
    store.close()
  }
}

// Single-writer synthetic fixture only. Persist Proof's generated identity and time
// before the first correction commit, independently of the replayed event log.
function correctionPlan(path, prefix, second, advanced) {
  const db = new DatabaseSync(path)
  try {
    const exists = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='restart_plan'").get()
    const saved = exists && db.prepare('SELECT events, proof_id, proof_time FROM restart_plan WHERE id=1').get()
    if (advanced) assert.ok(saved, 'missing correction plan')
    const prior = saved && JSON.parse(saved.events)
    const fresh = measure(second)
    const [stale] = invalidate([prefix[0].payload.result], fresh.contract.dependencies)
    assert.equal(stale.status, 'stale')
    assert.equal(fresh.result.status, 'accepted')
    if (saved) {
      // Never take the expected identity from the JSON being checked.
      const { proof_id: id, proof_time: recordedAt } = saved
      assert.match(id, /^[0-9a-f-]{36}$/)
      assert.equal(new Date(recordedAt).toISOString(), recordedAt)
      Object.assign(fresh.result, { id, recordedAt })
    }
    const planned = [...prefix,
      event('obsolete', 2, 'disposition', stale.reason, {
        findingId: 'defect', evidenceIds: [], outcome: 'stale' }),
      event('recheck', 2, 'evidence', 'Fresh width on C', { findingId: 'defect', ...fresh })
    ]
    if (saved) assert.deepEqual(prior, planned, 'revision history changed: correction plan changed')
    else {
      // Atomic independent fields detect plan drift, not coordinated database edits.
      db.exec(`CREATE TABLE IF NOT EXISTS restart_plan (
        id INTEGER PRIMARY KEY CHECK(id=1), events TEXT NOT NULL,
        proof_id TEXT NOT NULL, proof_time TEXT NOT NULL)`)
      db.prepare('INSERT INTO restart_plan (id, events, proof_id, proof_time) VALUES (1, ?, ?, ?)')
        .run(JSON.stringify(planned), fresh.result.id, fresh.result.recordedAt)
    }
    return planned
  } finally {
    db.close()
  }
}

// One private synthetic journey per file. A receipt advances in the same SQLite
// transaction as each insert, so a deleted challenge is not an interrupted one.
function initialEvents(pin) {
  const initial = measure(project(1))
  assert.equal(initial.result.status, 'rejected')
  if (pin) {
    assert.match(pin.proof_id, /^[0-9a-f-]{36}$/)
    assert.equal(new Date(pin.proof_time).toISOString(), pin.proof_time)
    Object.assign(initial.result, { id: pin.proof_id, recordedAt: pin.proof_time })
  }
  return [
    event('defect', 1, 'finding', 'Width outside tolerance', { injected: false, ...initial }),
    event('dispute', 1, 'challenge', 'Check the drawing revision', { findingId: 'defect' })
  ]
}

// Use the same exact SQL to create and verify each receipt trigger.
const initialTriggers = {
  initial_project: `CREATE TRIGGER initial_project AFTER INSERT ON ib_project_events
        BEGIN UPDATE initial_plan SET step=1 WHERE step=0; END`,
  initial_event: `CREATE TRIGGER initial_event AFTER INSERT ON black_box
        BEGIN UPDATE initial_plan SET step=step+1 WHERE step IN (1,2); END`
}

function pinStart(path) {
  const prefix = initialEvents()
  const { id, recordedAt } = prefix[0].payload.result
  const db = new DatabaseSync(path)
  try {
    db.exec(`SAVEPOINT pin_start;
      CREATE TABLE initial_plan (id INTEGER PRIMARY KEY CHECK(id=1), events TEXT NOT NULL,
        proof_id TEXT NOT NULL, proof_time TEXT NOT NULL, step INTEGER NOT NULL CHECK(step BETWEEN 0 AND 3)) STRICT;
      ${initialTriggers.initial_project};
      ${initialTriggers.initial_event};`)
    db.prepare('INSERT INTO initial_plan VALUES (1, ?, ?, ?, 0)').run(JSON.stringify(prefix), id, recordedAt)
    db.exec('RELEASE pin_start')
    return { prefix, step: 0 }
  } finally { db.close() }
}

function readStart(path) {
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    const trigger = db.prepare("SELECT sql FROM sqlite_schema WHERE type='trigger' AND name=?")
    for (const [name, sql] of Object.entries(initialTriggers)) {
      const stored = trigger.get(name)
      assert.ok(stored, 'missing initial receipt trigger')
      assert.equal(stored.sql, sql, 'initial receipt trigger changed: ' + name)
    }
    const pin = db.prepare('SELECT * FROM initial_plan WHERE id=1').get()
    assert.ok(pin, 'missing initial plan')
    const prefix = JSON.parse(pin.events)
    assert.deepEqual(prefix, initialEvents(pin), 'initial plan changed')
    const { step } = pin
    const rows = sql => db.prepare(sql).all().map(row => ({ ...row, body: JSON.parse(row.body) }))
    const first = project(1)
    assert.deepEqual(rows('SELECT * FROM ib_heads'), step ? [
      { k: JSON.stringify([projectId, first.id]), rev: 1, body: first }
    ] : [])
    assert.deepEqual(rows('SELECT * FROM ib_project_events ORDER BY seq'), step ? [
      { seq: 1, project: JSON.stringify(projectId), body: first }
    ] : [])
    assert.deepEqual(rows('SELECT * FROM black_box ORDER BY seq'),
      prefix.slice(0, Math.max(0, step - 1)).map((body, i) =>
        ({ seq: i + 1, project: projectId, event_id: body.id, body })), 'initial history changed')
    return { prefix, step }
  } finally { db.close() }
}
