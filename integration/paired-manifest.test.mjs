import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { tenantRegistry } from '../administration/tenants.mjs'
import { createCheckride } from '../packages/checkride/index.mjs'
import { collectPaired, replayPacket } from './bridge.mjs'
import { verifyPairedManifest as verify } from './paired-manifest.mjs'

const hash = x => createHash('sha256').update(x).digest('hex')
const now = () => new Date().toISOString()

async function fixture(path) {
  const snapshot = 'synthetic input', pin = hash(snapshot), executionId = randomUUID()
  const required = ['method','scope']
  const issuedAt = now()
  const board = createCheckride({ schemaVersion:1, projectId:'sample', revision:1,
    id:'review', scope:'dates', reviewers:required.map(id => ({ id, kind:'agent' })),
    injected:[{ id:'label', text:'Check day' }] }, { minimum:2, required, pin })
  const tasks = board.sessions, seats = new Map(), probes = [], completions = [], order = []
  let revealedAt
  await collectPaired({
    sessions:tasks,
    seal(id, ...rest) { board.seal(id, ...rest); order.push(['sealed', id]) },
    reveal() {
      const rows = board.reveal()
      revealedAt = now()
      order.push(['revealed'])
      return rows
    }
  }, snapshot, {
    prepare(task) {
      const seat = { ...task, marker:randomUUID(), runId:randomUUID(), externalSessionId:randomUUID() }
      seats.set(task.taskId, seat)
      return seat
    },
    read(request) {
      const { actor, target, challenge } = request
      const seat = seats.get(actor)
      const { runId, externalSessionId, marker } = seat
      const observation = actor === target ? { status:'read' } :
        { status:'denied', denialHash:hash(challenge), deniedAt:now() }
      Object.assign(seat, observation)
      probes.push({ actor, target, runHash:hash(runId), sessionHash:hash(externalSessionId), ...observation })
      return { ...request, runId, externalSessionId, ...observation, ...(actor === target ? { marker } : {}) }
    },
    finish({ taskId, reviewerId }) {
      const seat = seats.get(taskId)
      const findings = reviewerId === 'method' ? [{ id:'duration', text:'Check offsets' }] : []
      completions.push({ executionId, taskId, status:'completed', findingIds:findings.map(f => f.id),
        runHash:hash(seat.runId), sessionHash:hash(seat.externalSessionId) })
      order.push(['completed', taskId])
      return { ...seat, findings, peerAccess:'denied', fresh:true, isolated:true, readOnly:true }
    }
  })
  board.challenge('label', 'student', 'Check local dates')
  board.beginVerification()
  const evidence = board.evidence('label', 'proof', 'Local calendar comparison')
  board.verify('label', 'verifier', 'overturned', 'Different dates', [evidence])
  const report = board.report()
  const archive = JSON.stringify(report.events)
  if (path) replayPacket(report, path)
  const manifest = JSON.stringify({ version:1, mode:'synthetic', status:'completed',
    executionId, projectId:report.projectId, reviewId:report.id, revision:report.revision,
    scope:report.scope, pin, issuedAt, revealedAt, tasks, seals:report.seals, probes,
    completions, order, count:report.events.length, archiveSha256:hash(archive) })
  return { expected:hash(manifest), manifest, archive }
}

test('fresh reader requires the external identity even for a complete replacement', async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'paired-'))
  const a = await fixture(join(dir.path, 'a.db'))
  const b = await fixture(join(dir.path, 'b.db'))
  writeFileSync(join(dir.path, 'a.json'), a.manifest)
  writeFileSync(join(dir.path, 'b.json'), b.manifest)
  const reader = `
    import { openBlackBox } from '../packages/black-box/index.mjs'
    import { verifyPairedManifest } from './paired-manifest.mjs'
    import { readFileSync } from 'node:fs'
    import { join } from 'node:path'
    const [dir, expected, db, side] = process.argv.slice(1)
    const box = openBlackBox({path:join(dir, db+'.db')})
    const archive = box.exportJSON('sample')
    box.close()
    const manifest = readFileSync(join(dir, side+'.json'), 'utf8')
    try { console.log(JSON.stringify(verifyPairedManifest(expected, manifest, archive))) }
    catch { console.log('null') }
  `
  const read = (db, side, expected) => JSON.parse(execFileSync(process.execPath,
    ['--input-type=module', '-e', reader, dir.path, expected, db, side], { cwd:import.meta.dirname }))
  const matched = { status:'matched', mode:'synthetic', authenticated:false, events:5 }
  assert.deepEqual(read('a','a',a.expected), matched)
  assert.deepEqual(read('b','b',b.expected), matched)
  assert.equal(read('b','a',a.expected), null)
  assert.equal(read('a','b',a.expected), null)
  assert.equal(read('b','b',a.expected), null)
  assert.throws(() => verify(undefined, a.manifest, a.archive))
  assert.throws(() => verify(a.expected, undefined, a.archive))
  assert.throws(() => verify(a.expected, a.manifest, JSON.stringify(JSON.parse(a.archive).reverse())))
})

test('even a separately pinned malformed manifest cannot supply missing evidence', async () => {
  const { manifest, archive } = await fixture()
  for (const [name, change] of Object.entries({
    version:m => m.version++,
    pending:m => m.status = 'pending',
    execution:m => m.executionId = 'other',
    pin:m => m.pin = hash('other'),
    roster:m => m.tasks.pop(),
    emptySeal:m => m.seals.pop(),
    missingReceipt:m => delete m.seals[1].receipt,
    crossed:m => { const [a,b] = m.seals; [a.receipt,b.receipt] = [b.receipt,a.receipt] },
    finding:m => m.seals[0].findingIds.pop(),
    positive:m => m.probes.pop(),
    denial:m => m.probes[2].denialHash = m.probes[3].denialHash,
    incomplete:m => m.completions[1].status = 'pending',
    missing:m => m.completions.pop(),
    late:m => m.revealedAt = new Date(0).toISOString(),
    early:m => m.order.splice(2,0,m.order.pop()),
    boundary:m => m.count++
  })) {
    const m = JSON.parse(manifest)
    change(m)
    const text = JSON.stringify(m)
    assert.throws(() => verify(hash(text), text, archive), Error, name)
  }
})

test('registry distinguishes identical paired exports by source and request', async () => {
  const { manifest, archive, expected:manifestSha256 } = await fixture()
  const registry = tenantRegistry()
  const a = registry.provision('North', 'flight')
  const b = registry.provision('south', 'flight')
  for (const host of [a,b]) for (const event of JSON.parse(archive)) host.append(event)
  const north = a.issue('learner', 'same')
  const south = b.issue('learner', 'same')
  const expected = { tenant:'north', namespace:a.origin.namespace, requestId:'one',
    executionId:JSON.parse(manifest).executionId, projectId:'sample', revision:1,
    archiveSha256:hash(archive), manifestSha256 }
  const own = registry.exportPaired(north, 'one', manifest)
  const peer = registry.exportPaired(south, 'one', manifest)
  assert.notEqual(a.origin.namespace, b.origin.namespace)
  assert.equal(own.archive, registry.evidence.exportJSON(north, 'sample'))
  assert.equal(peer.archive, own.archive)
  const matched = { status:'matched', mode:'synthetic', authenticated:false, events:5 }
  assert.deepEqual(verify(manifestSha256, manifest, peer.archive), matched)
  assert.deepEqual(registry.verifyPaired(expected, own), matched)
  assert.deepEqual(registry.verifyPaired({ ...expected, ...b.origin }, peer), matched)
  assert.throws(() => registry.verifyPaired(own.receipt, own), /Unexpected/)
  for (const packet of [peer, registry.exportPaired(north, 'two', manifest),
    { ...peer, receipt:{ ...expected } }])
    assert.throws(() => registry.verifyPaired(expected, packet), /Unexpected/)
  for (const key of Object.keys(expected)) {
    const wrong = { ...expected, [key]:key === 'revision' ? 2 : 'other' }
    assert.throws(() => registry.verifyPaired(wrong, own), /Unexpected/, key)
    delete wrong[key]
    assert.throws(() => registry.verifyPaired(wrong, own), /Unexpected/, key)
  }
  for (const key of ['manifest','archive'])
    assert.throws(() => registry.verifyPaired(expected, { ...own, [key]:own[key] + ' ' }),
      /inconsistent/)
  assert.throws(() => tenantRegistry().verifyPaired(expected, own), /Unexpected/)
  assert.throws(() => registry.exportPaired(north, '', manifest), /Invalid/)
  const retired = a.retire()
  for (const session of [{}, north])
    assert.throws(() => registry.exportPaired(session, 'one', manifest), /Forbidden/)
  a.restore(retired)
  assert.throws(() => registry.exportPaired(north, 'one', manifest), /Forbidden/)
})
