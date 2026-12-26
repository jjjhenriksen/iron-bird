import test from 'node:test'
import { flightContract, verifyFlight } from '../packages/proof/index.mjs'
import { verifyPairedCorrection as check } from './paired-correction.mjs'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCheckride } from '../packages/checkride/index.mjs'
import { collectPaired, replayPacket } from './bridge.mjs'
import { verifyPairedManifest as verify } from './paired-manifest.mjs'

const hash = x => createHash('sha256').update(x).digest('hex')
const now = () => new Date().toISOString()

async function reviewFixture() {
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
  const before = verifyFlight(flightContract("sample",1), {authorized:true, runner:({id})=>id==="A"?{minutes:405,days:1}:{minutes:225,days:0}})
  assert.equal(before.status,"failed")
  const bad = board.evidence("duration","proof",before.reason,before)
  board.verify("duration","verifier","upheld","Offset error",[bad])
  const report = board.report()
  const archive = JSON.stringify(report.events)
  const manifest = JSON.stringify({ version:1, mode:'synthetic', status:'completed',
    executionId, projectId:report.projectId, reviewId:report.id, revision:report.revision,
    scope:report.scope, pin, issuedAt, revealedAt, tasks, seals:report.seals, probes,
    completions, order, count:report.events.length, archiveSha256:hash(archive) })
  return { expected:hash(manifest), manifest, archive }
}

const source = `const cases = JSON.parse(process.argv[2])
console.log(JSON.stringify(cases.map(({ id, departure, arrival }) => ({
  id,
  minutes: (Date.parse(arrival) - Date.parse(departure)) / 60000,
  days: (Date.parse(arrival.slice(0, 10)) - Date.parse(departure.slice(0, 10))) / 86400000
}))))
`
const reviewed = '77d5a37805d8c87dbdeb1f77a63d6b040263a356d92030b7250c798f4ed26e92'

function measure(bytes, contract, launch = execFileSync) {
  if (createHash('sha256').update(bytes).digest('hex') !== reviewed)
    throw Error('Unreviewed fixture')
  const inputs = contract.cases.map(({ id, departure, arrival }) => ({ id, departure, arrival }))
  return JSON.parse(launch(process.execPath, ['--input-type=module', '-', JSON.stringify(inputs)],
    { input: bytes, encoding: 'utf8', env: {}, timeout: 5000, maxBuffer: 4096 }))
}

async function fixture() {
  const {archive,manifest,expected} = await reviewFixture()
  const events=JSON.parse(archive), projectId='sample', revision=2
  const decision=events.at(-1)
  assert.equal(decision.payload.outcome,'upheld')
  const pins={projectId,student:'student',implementer:'builder',runner:'runner',authorized:true,
    directionId:'direction',buildId:'build',runId:'run',sha256:reviewed}
  function append(id,actor,record){
    events.push({schemaVersion:1,projectId,revision,id,actor,type:'evidence',timestamp:now(),
      source:'checkride:review',payload:{text:id,findingId:'duration',record}})
  }
  append('direction','student',{id:'direction',student:'student',projectId,findingId:'duration',
    dispositionId:decision.id,action:'correct-duration',revision})
  const contract=flightContract(projectId,2)
  const implementation={...contract.dependencies[0],sha256:reviewed}
  append('build','builder',{projectId,directionId:'direction',runId:'build',implementer:'builder',implementation})
  append('run','runner',{buildId:'build',runner:'runner',runId:'run',implementation,contract,
    outputs:measure(Buffer.from(source),contract)})
  return { events, manifest, pins, pairedSha256: expected }
}

function witness({ events, pairedSha256, pins }) {
  const link = JSON.stringify({ pairedSha256, fullSha256: hash(JSON.stringify(events)), pins })
  return { root: hash(link), link }
}

function reopen(events) {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'paired-correction-'))
  const packet = { schemaVersion: 1, id: 'history', projectId: 'sample', revision: 2, events }
  const { exported } = replayPacket(packet, join(dir.path, 'history.db'))
  assert.deepEqual(exported, events)
  return JSON.stringify(exported)
}

test('reopened review prefix and exactly one directed correction verify together', async () => {
  const f = await fixture()
  const { root, link } = witness(f)
  const archive = reopen(f.events)
  const result = check(root, link, f.manifest, archive)
  assert.equal(result.mode, 'synthetic')
  assert.equal(result.authenticated, false)
  assert.equal(result.review.status, 'matched')
  assert.equal(result.status, 'passed')
  assert.deepEqual(result.correction.proof.cases.map(c => [c.id, c.actual.minutes, c.actual.days]),
    [['A', 225, 1], ['B', 225, 0]])
  const mixed = JSON.stringify({ ...JSON.parse(f.manifest), count: f.events.length, archiveSha256: hash(archive) })
  assert.throws(() => verify(hash(mixed), mixed, archive), /inconsistent paired/)
})

test('external witness rejects replacement, changed pins and a substituted correction note', async () => {
  const f = await fixture()
  const { root, link } = witness(f)
  const archive = reopen(f.events)
  const other = await fixture()
  assert.throws(() => check(witness(other).root, link, f.manifest, archive), /Inconsistent/)
  assert.throws(() => check(root, link, other.manifest, archive), /inconsistent paired/)
  f.pins.runner = 'other'
  assert.throws(() => check(root, witness(f).link, f.manifest, archive), /Inconsistent/)
  f.pins.runner = 'runner'
  f.events.at(-1).payload.text = 'changed note'
  const changed = reopen(f.events)
  assert.throws(() => check(root, link, f.manifest, changed), /Inconsistent/)
  assert.throws(() => check(root, witness(f).link, f.manifest, changed), /Inconsistent/)
})

test('even a refreshed full commitment cannot replace original evidence or extend the tail', async () => {
  const f = await fixture()
  const changed = structuredClone(f.events)
  changed.find(e => e.type === 'evidence').payload.text = 'changed original evidence'
  const extra = [...f.events, { ...f.events.at(-1), id: 'extra' }]
  for (const events of [changed, extra]) {
    const { root, link } = witness({ ...f, events })
    assert.throws(() => check(root, link, f.manifest, reopen(events)), /inconsistent paired/)
  }
})

test('committed mismatched pins block and stale minutes fail on replay', async () => {
  const f = await fixture()
  const wrong = witness({ ...f, pins: { ...f.pins, runner: 'other' } })
  assert.equal(check(wrong.root, wrong.link, f.manifest, reopen(f.events)).status, 'blocked')
  f.events.at(-1).payload.record.outputs[0].minutes = 405
  const { root, link } = witness(f)
  assert.equal(check(root, link, f.manifest, reopen(f.events)).status, 'failed')
})

test('neither assigned reviewer may implement the correction', async () => {
  const outcomes = []
  for (const index of [0, 1]) {
    const f = await fixture()
    const { reviewerId } = JSON.parse(f.manifest).tasks[index]
    const build = f.events.at(-2)
    build.actor = build.payload.record.implementer = f.pins.implementer = reviewerId
    const { root, link } = witness(f)
    const result = check(root, link, f.manifest, reopen(f.events))
    assert.equal(result.review.status, 'matched')
    outcomes.push(result.status)
  }
  assert.deepEqual(outcomes, ['blocked', 'blocked'])
})

test('reviewers cannot direct or rerun a paired correction, even together', async () => {
  const base = await fixture()
  const [a, b] = JSON.parse(base.manifest).tasks.map(task => task.reviewerId)
  for (const [student, runner] of [[a, b], [b, a], [a, 'runner'], [b, 'runner'],
    ['student', a], ['student', b]]) {
    const f = structuredClone(base)
    const direction = f.events.at(-3)
    const rerun = f.events.at(-1)
    direction.actor = direction.payload.record.student = f.pins.student = student
    rerun.actor = rerun.payload.record.runner = f.pins.runner = runner
    const { root, link } = witness(f)
    const result = check(root, link, f.manifest, reopen(f.events))
    assert.equal(result.review.status, 'matched')
    assert.equal(result.status, 'blocked')
  }
})

test('a Proof response identifies one challenge and survives SQLite reopen', async () => {
  const { openBlackBox } = await import('../packages/black-box/index.mjs')
  using dir = mkdtempDisposableSync(join(tmpdir(), 'response-'))
  const path = join(dir.path, 'history.sqlite')
  const writer = openBlackBox({ path })
  const required = ['time','dates']
  const scope = { schemaVersion:1, projectId:'flight', revision:1 }
  const proof = { ...scope, id:'proof-1' }
  let expected
  try {
    const board = createCheckride({ ...scope, id:'review', scope:'elapsed',
      reviewers:required.map(id => ({ id, kind:'agent' })) }, { required }, writer)
    for (const task of board.sessions)
      board.seal(task.sessionId, [{ id:task.reviewerId, text:'Check offsets' }])
    board.reveal()
    const first = board.challenge('time','student','Units?')
    const second = board.challenge('time','student','Offsets?')
    const other = board.challenge('dates','student','Calendar?')
    board.beginVerification()
    const answer = (challengeId, record = proof, proofResultId = proof.id) =>
      board.evidence('time','proof','Compared offsets',record,{ challengeId, proofResultId })
    const prior = writer.replay('flight')
    for (const invalid of [other, 'missing', undefined, 'time'])
      assert.throws(() => answer(invalid), /challenge/)
    assert.throws(() => answer(first, null), /Proof/)
    assert.throws(() => answer(first, proof, 'wrong'), /Proof/)
    assert.throws(() => answer(first, { ...proof, revision:2 }), /scope/)
    const observation = { ...scope, id:'obs1' }
    for (const patch of [
      { observation, observationId:'obs2' },
      { observation:{ ...observation, projectId:'elsewhere' } },
      { observation:{ ...observation, revision:2 } },
      { observation:null }, { observationId:'' }
    ]) {
      assert.throws(() => answer(first, { ...proof, ...patch }), /observation/)
      assert.deepEqual(writer.replay('flight'), prior)
    }
    assert.deepEqual(writer.replay('flight'), prior)
    answer(second, { ...proof, observation, observationId:observation.id })
    answer(first)
    board.evidence('time','proof','Ordinary evidence',proof)
    expected = writer.replay('flight')
    const responses = expected.slice(prior.length).map(row => row.payload)
    assert.deepEqual(responses.map(row => row.challengeId), [second, first, undefined])
    assert.deepEqual(responses.map(row => row.proofResultId), [proof.id, proof.id, undefined])
    assert.ok(responses.every(row => row.findingId === 'time'))
  } finally { writer.close() }
  const reader = openBlackBox({ path })
  try { assert.deepEqual(reader.replay('flight'), expected) } finally { reader.close() }
})
