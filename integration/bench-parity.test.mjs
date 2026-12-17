import test from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { randomUUID } from 'node:crypto'

// Never enumerate package trees: other tests create and remove SQLite scratch
// directories there. Missing runtime inputs must still fail the copy.
const modules = {
  'packages/black-box': ['index', 'providers', 'promotion'],
  'packages/checkride': ['index', 'policy'],
  'packages/core': ['index'],
  'packages/proof': ['index', 'records', 'flight', 'inspection'],
  integration: ['bridge', 'scenarios']
}

function stage(t, paths, source = join(import.meta.dirname, '..')) {
  const root = mkdtempSync(join(tmpdir(), 'bench-'))
  t.after(() => rmSync(root, { recursive: true }))
  for (const path of paths) {
    for (const name of modules[path]) {
      const file = join(path, name + '.mjs')
      cpSync(join(source, file), join(root, file))
    }
  }
  return root
}

test('bench staging skips transient directories but requires runtime files', t => {
  const path = 'packages/black-box'
  const all = Object.keys(modules)
  const source = stage(t, all)
  mkdirSync(join(source, path, 'black-box-test-scratch'))
  for (const paths of [[path], all]) {
    const root = stage(t, paths, source)
    assert.deepEqual(readdirSync(join(root, path)).sort(),
      ['index.mjs', 'promotion.mjs', 'providers.mjs'])
  }
  const missing = join(source, path, 'providers.mjs')
  unlinkSync(missing)
  assert.throws(() => stage(t, all, source), { code: 'ENOENT', path: missing })
})

function load(root, path) {
  return import(pathToFileURL(join(root, path)))
}

function alone(t, name) {
  const path = 'packages/' + name
  return load(stage(t, [path]), path + '/index.mjs')
}

// Independent inputs, never extracted from the combined packet.
async function standalone(t) {
  const projectId = 'synthetic-bench'
  const { inspectionDemo } = await alone(t, 'proof')
  const { before, after, stale, transfer, pending } = inspectionDemo(projectId)
  assert.equal(before.contract.unit, 'mm')
  assert.equal(before.observation.unit, 'mm')
  assert.equal(before.observation.source, 'synthetic bench')
  assert.deepEqual([before, after, ...stale, transfer, pending].map(r => r.status),
    ['inconclusive', 'accepted', 'stale', 'stale', 'blocked', 'blocked'])

  const { createCheckride } = await alone(t, 'checkride')
  const required = ['method', 'scope']
  const board = createCheckride({
    schemaVersion: 1, projectId, revision: 1, id: 'review-synthetic-bench',
    scope: 'CR-002 drawing B, S1 bore',
    reviewers: required.map(id => ({ id, kind: 'agent' })),
    injected: [{ id: 'nominal', text: 'Pass at nominal reading' }]
  }, { required, minimum: 2 })
  const [method, scope] = board.sessions
  board.seal(method.sessionId, [{ id: 'uncertainty', text: 'The interval crosses the tolerance limit.' }])
  board.seal(scope.sessionId, [])
  board.reveal()
  board.challenge('nominal', 'student', 'Does 10.04 ± 0.03 mm fit within 9.95–10.05 mm?')
  board.beginVerification()
  for (const [id, outcome, reason] of [
    ['nominal', 'overturned', '10.01–10.07 mm crosses 10.05 mm. Inconclusive, not a rejection.'],
    ['uncertainty', 'upheld', 'Original inspection needs new evidence.']
  ]) {
    const evidence = board.evidence(id, 'proof', before.reason, before)
    board.verify(id, 'verifier', outcome, reason, [evidence])
  }
  const report = board.report()
  const events = [...report.events]
  for (const [record, text] of [
    [after, 'New S1 observation: ' + after.reason],
    ...stale.map(r => [r, 'Drawing B evidence stale for C']),
    [transfer, 'Transfer refused'], [pending, 'Request S2 inspection']
  ]) {
    events.push({ schemaVersion: 1, id: randomUUID(), projectId, revision: record.revision,
      type: 'evidence', actor: 'proof', source: 'synthetic follow-up', timestamp: new Date().toISOString(),
      payload: { findingId: 'nominal', text, record } })
  }

  const { openBlackBox } = await alone(t, 'black-box')
  const history = openBlackBox({ path: ':memory:' })
  try {
    history.importJSON(JSON.stringify(events))
    const exported = JSON.parse(history.exportJSON(projectId))
    assert.deepEqual(exported, events)
    return { report, exported }
  } finally { history.close() }
}

// Rename only generated identities, consistently across all references.
// Keep observation timestamps, stable IDs, provenance and payloads literal.
function comparable({ report, exported }) {
  const packet = JSON.parse(JSON.stringify({ report, exported }))
  const ids = new Map()
  function token(id) {
    assert.match(id, /^[0-9a-f-]{36}$/)
    if (!ids.has(id)) ids.set(id, ids.size)
    return ids.get(id)
  }
  for (const seal of packet.report.seals) {
    seal.id = token(seal.id)
    seal.sessionId = token(seal.sessionId)
    delete seal.sealedAt
  }
  for (const event of [...packet.report.events, ...packet.exported]) {
    delete event.timestamp
    if (event.type !== 'finding') event.id = token(event.id)
    const payload = event.payload
    if (payload.sessionId) payload.sessionId = token(payload.sessionId)
    if (payload.evidenceIds) payload.evidenceIds = payload.evidenceIds.map(token)
    if (payload.record) {
      payload.record.id = token(payload.record.id)
      delete payload.record.recordedAt
    }
  }
  return packet
}

test('CR-002: standalone exports agree with combined replay and detect a redirected reference', async t => {
  const expected = comparable(await standalone(t))
  const root = stage(t, Object.keys(modules))
  const { bench } = await load(root, 'integration/scenarios.mjs')
  const { history, mode, ...report } = bench(join(root, 'history.sqlite'))
  assert.equal(mode, 'synthetic fixture; no live sessions')
  const actual = { report, exported: history.exported }
  const reconcile = () => assert.deepEqual(comparable(actual), expected)
  reconcile()

  // Both decisions cite the same observation but different evidence events.
  const [first, second] = actual.exported.filter(e => e.type === 'disposition')
  assert.notDeepEqual(first.payload.evidenceIds, second.payload.evidenceIds)
  first.payload.evidenceIds = second.payload.evidenceIds
  assert.throws(reconcile, { code: 'ERR_ASSERTION', message: /evidenceIds/ })
})
