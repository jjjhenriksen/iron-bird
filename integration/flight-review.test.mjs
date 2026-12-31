import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { openBlackBox } from '../packages/black-box/index.mjs'
import { flightContract, verifyFlight } from '../packages/proof/flight.mjs'
import { checkFlightReview as check, flightReviewSnapshot, flightRerunInputs } from './flight-review.mjs'

const digest = text => createHash('sha256').update(text).digest('hex')
const hash = value => digest(JSON.stringify(value))
const iso = () => new Date().toISOString()

// Synthetic host. Exercise the actual staged entry, not a reconstructed board.
async function exercise(t) {
  const dir = mkdtempSync(join(tmpdir(),'ib-flight-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const sdk = join(dir,'node_modules/openclaw')
  mkdirSync(join(dir,'node_modules'))
  if (process.env.IRON_BIRD_SDK) symlinkSync(process.env.IRON_BIRD_SDK,sdk,'dir')
  else {
    mkdirSync(sdk)
    writeFileSync(join(sdk,'package.json'),JSON.stringify({exports:{'./plugin-sdk/plugin-entry':'./entry.mjs'}}))
    writeFileSync(join(sdk,'entry.mjs'),'export const definePluginEntry = entry => entry')
  }
  const root = join(dir,'plugin')
  execFileSync(process.execPath,['plugins/review-board/build.mjs',root],{cwd:new URL('..',import.meta.url)})
  const {default:entry,registerSpecialistCoordinator} = await import(pathToFileURL(join(root,'index.mjs')))
  const projectId = 'synthetic-flight', checkrideId = 'flight-1', required = ['systems','safety']
  const packet = flightReviewSnapshot(projectId)
  const snapshot = JSON.stringify(packet), pin = digest(snapshot)
  const policy = {projectId,revision:1,pin,scope:'CR-001',required,minimum:2,allowLaunch:true,allowPlanning:true}
  const path = join(dir,'flight.sqlite')
  const journal = openBlackBox({path})
  t.after(()=>journal.close())
  const pairs = {}
  let launch, challenge
  const issuedAt = Date.now()
  const coordinator = registerSpecialistCoordinator({
    pluginConfig:policy, registerTool(tool) { if(tool.name.endsWith('_launch')) launch = tool },
    runtime:{subagent:{
      run({sessionKey,message,extraSystemPrompt}) {
        const {reviewerId:id} = JSON.parse(message.split('\n')[1])
        const runId = 'fixture-'+id, sessionId = 'example-'+id
        pairs[id] = [{event:{runId,sessionId,prompt:message,systemPrompt:extraSystemPrompt,tools:[]},
          context:{sessionKey,sessionId,runId}}]
        return {sessionKey,runId}
      },
      waitForRun({runId}) {
        const [{event,context}] = pairs[runId.slice(8)]
        const text = runId === 'fixture-systems' ? 'A ignores time zone offsets.' : 'Preserve the local date.'
        return {status:'ok',runId,sessionKey:context.sessionKey,
          terminalReply:{disposition:'visible',text:text+'\n'+event.prompt.split('\n').at(-1)}}
      }
    }}
  },{journal,workspace:'lab',expiresAt:issuedAt+60000,flightDispute:{projectId,checkrideId,pin}})
  t.after(coordinator.dispose)
  const args = {schemaVersion:1,projectId,id:checkrideId,revision:1,snapshot,pin,
    scope:policy.scope,reviewers:required.map(id=>({id,kind:'agent'}))}
  await assert.rejects(launch.execute('fixture',{...args,id:'other'}))
  await assert.rejects(launch.execute('fixture',{...args,injected:[]}))
  assert.equal(Object.keys(pairs).length,0)
  const result = await launch.execute('fixture',args)
  assert.doesNotMatch(JSON.stringify([result,pairs]),/Remove \+1 day/)
  const receipts = required.map(reviewerId=>{
    const [{event,context}] = pairs[reviewerId]
    const {taskId} = JSON.parse(event.prompt.split('\n')[1])
    return {reviewerId,taskId,pin,revision:1,runHash:digest(context.runId),
      sessionHash:digest(context.sessionKey),denialHash:digest(reviewerId),deniedAt:iso(),
      fresh:true,readOnly:true,isolated:true,peerAccess:'denied'}
  })
  const board = coordinator.seal(result,pairs,receipts)
  assert.deepEqual(journal.replay(projectId),[])
  const [label,duration,peer] = board.reveal()
  assert.equal(label.payload.injected,true)
  assert.equal(duration.id,receipts[0].taskId)
  assert.equal(peer.id,receipts[1].taskId)
  const student = 'owner', verifier = 'verifier'
  let workspace = 'unrelated'
  entry.register({pluginConfig:policy,registerTool(tool) { if(tool.name.endsWith('_challenge')) challenge = tool },
    reviewHost:{authenticate:()=>({actor:student,workspace}),resolveChallenge:()=>board}})
  const [a] = packet.contract.cases
  const ask = () => challenge.execute('fixture',{projectId,checkrideId,revision:1,findingId:label.id,
    reason:a.departure+' to '+a.arrival+' crosses a local date.'})
  await assert.rejects(ask(),/Challenge unavailable/)
  workspace = 'lab'
  const challengeId = (await ask()).details.eventId
  const before = verifyFlight(packet.contract,{authorized:true,runner:({id})=>packet.outputs.find(o=>o.id===id)})
  board.beginVerification()
  const dates = board.evidence(label.id,verifier,'Both local labels match.',before,
    {challengeId,proofResultId:before.id})
  board.verify(label.id,verifier,'overturned','Keep +1 for A, 0 for B.',[dates])
  board.dissent(label.id,peer.actor,'Specify local dates, not UTC.')
  const elapsed = board.evidence(duration.id,verifier,before.reason,before)
  const dispositionId = board.verify(duration.id,verifier,'upheld','A is 405, not 225.',[elapsed])
  const report = board.report()
  const pins = {projectId,checkrideId,required,issuedAt,pin,student,verifier,challengeId,
    durationId:duration.id,reportSha256:hash(report)}
  const pending = check(report,pins,journal.exportJSON(projectId))
  assert.equal(pending.status,'awaiting-direction')
  assert.equal(pending.links.dispositionId,dispositionId)
  const reviewers = journal.metrics(projectId)
  assert.ok(!reviewers.some(r=>r.reviewer==='fixture'))
  assert.deepEqual(reviewers.map(r=>r.reviewer),required)
  coordinator.dispose()
  await assert.rejects(ask(),/Challenge unavailable/)

  // Only the fixture supplies a student direction and a reviewed implementation.
  // The program receives no expected answers, session records or credentials.
  const direction = {id:'direct',student,projectId,findingId:duration.id,
    dispositionId,action:'correct-duration',revision:2}
  const source = 'const rows=JSON.parse(process.argv[2]);console.log(JSON.stringify(rows.map(({id,departure:d,arrival:a})=>({id,minutes:(Date.parse(a)-Date.parse(d))/60000,days:(Date.parse(a.slice(0,10))-Date.parse(d.slice(0,10)))/86400000}))))'
  const contract = flightContract(projectId,2)
  const correction = {directionId:'direct',buildId:'build',runId:'run',runner:'runner',implementer:'builder',
    authorized:true,sha256:digest(source)}
  const {directionId,buildId,runId,runner,implementer,sha256} = correction
  const implementation = {...contract.dependencies[0],sha256}
  const build = {projectId,directionId,runId:buildId,implementer,implementation}
  let launches = 0
  function run(authorization, choice, bytes) {
    const inputs = flightRerunInputs(report,pins,journal.exportJSON(projectId),authorization,choice,build)
    assert.equal(digest(bytes),authorization.sha256)
    assert.deepEqual(inputs,contract.cases.map(({id,departure,arrival})=>({id,departure,arrival})))
    launches++
    return JSON.parse(execFileSync(process.execPath,['-',JSON.stringify(inputs)],{env:{},input:bytes,timeout:5000}))
  }
  assert.throws(()=>run({...correction,authorized:false},direction,source))
  assert.throws(()=>run(correction,undefined,source))
  assert.throws(()=>run(correction,{...direction,findingId:label.id},source))
  assert.throws(()=>run(correction,direction,source+' '))
  assert.equal(launches,0)
  const outputs = run(correction,direction,source)
  assert.equal(launches,1)
  const tail = [
    [directionId,student,direction],
    [buildId,implementer,build],
    [runId,runner,{runId,buildId,runner,implementation,contract,outputs}]
  ].map(([id,actor,record])=>({schemaVersion:1,id,actor,revision:2,projectId,source:'checkride:'+checkrideId,
    timestamp:iso(),type:'evidence',payload:{text:id,record,findingId:duration.id}}))
  const rows = [...report.events,...tail]
  correction.archiveSha256 = hash(rows)
  journal.importJSON(JSON.stringify(tail))
  assert.throws(()=>journal.importJSON(JSON.stringify(tail)),/Duplicate/)
  journal.close()
  const reopened = openBlackBox({path})
  try {
    const archive = reopened.exportJSON(projectId)
    assert.equal(archive,JSON.stringify(rows))
    assert.equal(reopened.trace(projectId,'label').disposition.payload.outcome,'overturned')
    assert.equal(reopened.trace(projectId,duration.id).events.at(-1).id,runId)
    return {report,pins,archive,correction}
  } finally {reopened.close()}
}

test('original staged board → scoped challenge → direction → separate calculation → SQLite reopen',async t=>{
  const {report,pins,archive,correction} = await exercise(t)
  const result = check(report,pins,archive,correction)
  assert.equal(result.status,'passed')
  assert.equal(result.authenticated,false)
  assert.equal(check(report,{...pins,required:pins.required.toReversed()},archive,correction).status,'passed')
  assert.deepEqual(result.before.cases.map(c=>c.actual.minutes),[405,225])
  assert.equal(result.stale.status,'stale')
  assert.deepEqual(result.after.cases.map(c=>[c.actual.minutes,c.actual.days]),[[225,1],[225,0]])
  assert.equal(check(report,pins,archive).status,'blocked')
  assert.equal(check(report,pins,JSON.stringify(report.events),correction).status,'blocked')
  assert.equal(check(report,{...pins,pin:'d'.repeat(64)},archive,correction).status,'blocked')
  assert.equal(check(report,pins,archive,{...correction,authorized:false}).status,'blocked')
  const changed = JSON.parse(archive)
  changed.at(-1).payload.record.outputs[0].minutes = 405
  assert.equal(check(report,pins,JSON.stringify(changed),correction).status,'blocked')
  assert.equal(check(report,pins,JSON.stringify(changed),{...correction,archiveSha256:hash(changed)}).status,'failed')
})

test('even new commitments cannot repair missing or crossed links',async t=>{
  const f = await exercise(t)
  for (const edit of [
    r=>r.conclusions[0].status='upheld',
    r=>r.events[7].payload.challengeId=r.events[3].id,
    r=>r.events[7].payload.proofResultId='other',
    r=>r.events.splice(5,1), r=>r.events[0].payload.injected=false,
    r=>r.events[3].payload.text='wrong date', r=>r.events[4].payload.challengeId='other',
    r=>r.events[6].actor='owner', r=>r.events[6].payload.findingId=r.events[1].id,
    r=>r.events[7].payload.record.cases[0].actual.minutes=225,
    r=>r.events[8].payload.outcome='overturned',
    r=>r.seals[1].receipt.denialHash=r.seals[0].receipt.denialHash,
    (r,tail)=>tail[0].payload.record.dispositionId=r.events[5].id,
    (r,tail)=>tail[1].payload.record.directionId='wrong',
    (r,tail)=>tail[2].payload.record.buildId='other',
    (r,tail,c)=>{tail[2].actor=tail[2].payload.record.runner=c.runner=c.implementer},
    (r,tail,c)=>{tail[2].actor=tail[2].payload.record.runner=c.runner=r.seals[1].reviewerId},
    (r,tail)=>tail.pop()
  ]) {
    const {report,pins,correction,archive} = structuredClone(f)
    const tail = JSON.parse(archive).slice(-3)
    edit(report,tail,correction)
    const rows = [...report.events,...tail]
    pins.reportSha256 = hash(report)
    correction.archiveSha256 = hash(rows)
    assert.equal(check(report,pins,JSON.stringify(rows),correction).status,'blocked',String(edit))
  }
})

// #46. The host authority below is simulated; the runner and journal are real.
import { chmodSync, existsSync, readFileSync, realpathSync, appendFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { startDirectedFlight, recoverDirectedFlight } from './flight-recovery.mjs'

async function directed(t) {
  const {report,pins,archive,correction} = await exercise(t)
  const dir = realpathSync(mkdtempSync(join(tmpdir(),'ib-rerun-')))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const path = join(dir,'review.sqlite')
  const box = openBlackBox({path})
  box.importJSON(JSON.stringify(report.events))
  box.close()
  chmodSync(path,0o600)
  const [direction,build] = JSON.parse(archive).slice(9,11).map(e=>e.payload.record)
  delete correction.archiveSha256
  correction.sha256 = build.implementation.sha256 =
    '77d5a37805d8c87dbdeb1f77a63d6b040263a356d92030b7250c798f4ed26e92'
  const facts = {report,pins,correction,direction,build}
  return {path,facts,read(){
    const db = openBlackBox({path})
    try { return db.replay(pins.projectId) } finally { db.close() }
  }}
}

test('No new execution after interrupted CR-001 dispatch or lost commit acknowledgement',async t=>{
  const {path,facts,read} = await directed(t)
  const crash = stage => {
    const child = spawnSync(process.execPath,['--input-type=module','-e',`
      import { readFileSync, writeSync } from 'node:fs'
      import { startDirectedFlight, recoverDirectedFlight } from './flight-recovery.mjs'
      const {path,facts,retained} = JSON.parse(readFileSync(0))
      const value = retained ? recoverDirectedFlight(path,facts,retained).appended
        : startDirectedFlight(path,facts,()=>true)
      writeSync(1, JSON.stringify(value))
      process.kill(process.pid,'SIGKILL')
    `],{env:{},cwd:import.meta.dirname,input:JSON.stringify({path,facts,retained:stage}),timeout:8000})
    assert.equal(child.signal,'SIGKILL',child.stderr.toString())
    return JSON.parse(child.stdout)
  }
  const retained = crash()
  assert.equal(read().length,9)
  assert.throws(()=>startDirectedFlight(path,facts,()=>true),/EEXIST/)
  assert.throws(()=>recoverDirectedFlight(path,facts,{...retained,commitment:digest('other')}))
  assert.throws(()=>recoverDirectedFlight(path,facts,{...retained,archiveSha256:digest('other')}))
  assert.equal(read().length,9)
  assert.equal(crash(retained),3)
  assert.equal(hash(read()),retained.archiveSha256)
  const {replay,appended} = recoverDirectedFlight(path,facts,retained)
  assert.equal(appended,0)
  assert.equal(replay.authenticated,false)
  assert.equal(replay.status,'passed')
  assert.deepEqual(replay.after.cases.map(c=>c.actual),[{minutes:225,days:1},{minutes:225,days:0}])
  assert.equal(read().length,12)
  assert.throws(()=>startDirectedFlight(path,facts,()=>true))
})

test('Bad directions, unauthorized runner or wrong bytes create no reservation; uncertain start stays spent',async t=>{
  const {path,facts,read} = await directed(t)
  const {direction,correction} = facts
  for (const change of [{direction:null},{direction:{...direction,student:'other'}},
    {correction:{...correction,authorized:false}},{correction:{...correction,runner:correction.implementer}},
    {correction:{...correction,sha256:digest('different')}}])
    assert.throws(()=>startDirectedFlight(path,{...facts,...change},()=>true))
  assert.throws(()=>startDirectedFlight(path,facts,()=>false))
  assert.equal(existsSync(path+'.started'),false)
  let n=0
  assert.throws(()=>startDirectedFlight(path,facts,()=>++n<2))
  assert.equal(existsSync(path+'.started'),true)
  assert.equal(existsSync(path+'.result'),false)
  assert.throws(()=>startDirectedFlight(path,facts,()=>true),/EEXIST/)
  assert.throws(()=>recoverDirectedFlight(path,facts,{}))
  assert.equal(read().length,9)
})

test('A partial journal or a changed checkpoint cannot be completed by replay',async t=>{
  for (const target of ['partial','result','claim']) {
    const {path,facts,read}=await directed(t)
    const retained=startDirectedFlight(path,facts,()=>true)
    if (target==='partial') {
      const box=openBlackBox({path})
      box.append(JSON.parse(readFileSync(path+'.result')).tail[0])
      box.close()
    } else appendFileSync(path+(target==='claim'?'.started':'.result'),' ')
    const prior=read()
    assert.throws(()=>recoverDirectedFlight(path,facts,retained))
    assert.deepEqual(read(),prior)
  }
})
