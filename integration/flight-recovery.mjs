// #46. Private coordinator only. Authentication and independent principal
// resolution belong to the host, never to a journal, tool or saved result.
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { closeSync, existsSync, fsyncSync, lstatSync, openSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute } from 'node:path'
import { isDeepStrictEqual as same } from 'node:util'
import { openBlackBox, sqliteProvider } from '../packages/black-box/index.mjs'
import { flightContract } from '../packages/proof/flight.mjs'
import { checkFlightReview, flightRerunInputs } from './flight-review.mjs'

const sha = value => createHash('sha256').update(value).digest('hex')
const hash = value => sha(JSON.stringify(value))
const requireIt = ok => { if (!ok) throw Error('Unconfirmed flight correction') }
// Fixed, reviewed CR-001 program only. No caller-provided code or file paths
// are run. Its inputs omit the answers, journal and actor information.
const source = `const cases = JSON.parse(process.argv[2])
console.log(JSON.stringify(cases.map(({ id, departure, arrival }) => ({
  id,
  minutes: (Date.parse(arrival) - Date.parse(departure)) / 60000,
  days: (Date.parse(arrival.slice(0, 10)) - Date.parse(departure.slice(0, 10))) / 86400000
}))))
`
const reviewed = '77d5a37805d8c87dbdeb1f77a63d6b040263a356d92030b7250c798f4ed26e92'

function file(path) {
  const s = lstatSync(path,{bigint:true})
  requireIt(s.isFile() && s.nlink === 1n && s.uid === BigInt(process.getuid()) && !(s.mode & 0o077n))
  return [String(s.dev),String(s.ino)]
}
function publish(path,value) {
  const fd = openSync(path,'wx',0o600)
  try {
    writeFileSync(fd,JSON.stringify(value))
    fsyncSync(fd)
  } finally { closeSync(fd) }
  const parent = openSync(dirname(path),'r')
  try { fsyncSync(parent) } finally { closeSync(parent) }
}
function context(path, facts) {
  requireIt(isAbsolute(path) && realpathSync(path) === path)
  const parent = lstatSync(dirname(path))
  requireIt(parent.isDirectory() && parent.uid === process.getuid() && !(parent.mode & 0o077))
  const identity = file(path)
  const {report,pins,correction,direction,build} = structuredClone(facts)
  const {projectId,checkrideId,durationId} = pins
  requireIt(projectId === 'synthetic-flight' && correction.sha256 === reviewed &&
    !Object.hasOwn(correction,'archiveSha256') && sha(source) === reviewed)
  const prefix = JSON.stringify(report.events)
  const inputs = flightRerunInputs(report,pins,prefix,correction,direction,build)
  const binding = hash(['flight-rerun/v1',identity,pins,correction,direction,build,inputs])
  const stable = () => requireIt(same(file(path),identity))
  return {report,pins,correction,direction,build,projectId,checkrideId,durationId,
    prefix,inputs,binding,stable}
}

// Call only while the original direction and independent runner admission
// are current. A crash after reservation is never permission to retry.
export function startDirectedFlight(path,facts,assertCurrent) {
  const ctx = context(path,facts)
  const {projectId,checkrideId,durationId,direction,build,correction,inputs,binding,stable} = ctx
  const {runId,buildId,implementer,runner} = correction
  const journal = openBlackBox({path})
  try {
    const guard = () => {
      requireIt(assertCurrent(binding) === true)
      stable()
      requireIt(journal.exportJSON(projectId) === ctx.prefix)
    }
    guard()
    publish(path+'.started',{binding})
    // An orphan result also consumes the slot. Never run over it.
    requireIt(!existsSync(path+'.result'))
    guard()
    const child = spawnSync(process.execPath,['-',JSON.stringify(inputs)],{
      input:source,env:{},encoding:'utf8',timeout:5000,maxBuffer:4096
    })
    requireIt(!child.error && child.status === 0 && !child.signal && !child.stderr &&
      Number.isSafeInteger(child.pid) && child.pid > 0 && child.pid !== process.pid)
    guard()
    const receipt = {runId,buildId,runner,implementation:build.implementation,
      contract:flightContract(projectId,2),outputs:JSON.parse(child.stdout)}
    const tail = [[direction.id,direction.student,direction],[buildId,implementer,build],[runId,runner,receipt]]
      .map(([id,actor,record])=>({schemaVersion:1,id,actor,revision:2,projectId,
        source:'checkride:'+checkrideId,timestamp:new Date().toISOString(),type:'evidence',
        payload:{text:id,record,findingId:durationId}}))
    const packet = {binding,tail,archiveSha256:hash([...ctx.report.events,...tail])}
    verify(ctx,packet)
    publish(path+'.result',packet)
    // Retain this in the trusted coordinator, separately from Black Box.
    return Object.freeze({commitment:hash(packet),archiveSha256:packet.archiveSha256})
  } finally { journal.close() }
}

function verify(ctx,packet) {
  const {report,pins,correction,binding,direction,build} = ctx
  requireIt(packet.binding === binding && packet.tail.length === 3 &&
    same(packet.tail[0].payload.record,direction) && same(packet.tail[1].payload.record,build))
  const expected = JSON.stringify([...report.events,...packet.tail])
  const result = checkFlightReview(report,pins,expected,{...correction,archiveSha256:packet.archiveSha256})
  requireIt(['passed','failed'].includes(result.status) && result.authenticated === false)
  return expected
}

// Recovery has no executor or approval callback. Only the exact nine-row
// prefix may advance; a matching completed batch is read-only on replay.
export function recoverDirectedFlight(path,facts,retained) {
  const ctx = context(path,facts)
  const {report,pins,correction,projectId,prefix,binding,stable} = ctx
  file(path+'.started')
  requireIt(readFileSync(path+'.started','utf8') === JSON.stringify({binding}))
  file(path+'.result')
  const bytes = readFileSync(path+'.result','utf8')
  requireIt(sha(bytes) === retained.commitment)
  const packet = JSON.parse(bytes)
  requireIt(packet.archiveSha256 === retained.archiveSha256)
  const expected = verify(ctx,packet)
  stable()
  const db = sqliteProvider(path)
  const journal = openBlackBox({provider:{...db,commit(project,n,rows) {
    stable()
    requireIt(project === projectId && n === report.events.length && rows.length === 3)
    db.commit(project,n,rows)
  }}})
  let appended = 0
  try {
    const prior = journal.exportJSON(projectId)
    requireIt(prior === prefix || prior === expected)
    if (prior === prefix) appended = journal.importJSON(JSON.stringify(packet.tail))
    requireIt(journal.exportJSON(projectId) === expected)
  } finally { journal.close() }
  stable()
  const reopened = openBlackBox({path})
  try {
    const saved = reopened.exportJSON(projectId)
    requireIt(saved === expected)
    const replay = checkFlightReview(report,pins,saved,{...correction,archiveSha256:retained.archiveSha256})
    requireIt(['passed','failed'].includes(replay.status))
    return {appended,replay}
  } finally { reopened.close() }
}
