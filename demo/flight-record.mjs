import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { replayPacket } from '../integration/bridge.mjs'
import { checkArchivedFlightHandoff } from '../integration/handoff.mjs'
import { verifyFlight } from '../packages/proof/index.mjs'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')
// Only this fixed source runs. Never launch code from an archive.
const source = `const cases = JSON.parse(process.argv[2])
const date = stamp => Date.parse(stamp.slice(0, 10))
console.log(JSON.stringify(cases.map(({ id, departure, arrival }) => ({
  id, minutes: (Date.parse(arrival) - Date.parse(departure)) / 60000,
  days: (date(arrival) - date(departure)) / 86400000
}))))`

const projectId = 'synthetic-flight'
function pins(id) {
  return { projectId, authorized: true, student: 'student', implementer: 'builder', runner: 'runner',
    directionId: id + '-direction', buildId: id + '-build', runId: id + '-run', sha256: hash(source) }
}

export function recordFlight(path, report) {
  const id = randomUUID()
  const { student, implementer, runner, directionId, buildId, runId, sha256 } = pins(id)
  const events = [...report.events]
  const envelope = { schemaVersion: 1, projectId, revision: 2 }
  function append(id, actor, text, record) {
    events.push({ ...envelope, id, actor, type: 'evidence', source: 'synthetic',
      timestamp: new Date().toISOString(), payload: { findingId: 'duration', text, record } })
  }
  let implementation
  return {
    direct(contract, dispositionId, revision) {
      const decision = events.findLast(e => e.type === 'disposition' && e.payload.findingId === 'duration')
      if (!decision || decision.id !== dispositionId || decision.payload.outcome !== 'upheld' ||
          decision.revision !== revision || contract.revision !== revision + 1)
        throw Error('Direction does not match the reviewed duration and revision')
      append(directionId, student, 'Correct elapsed time only', {
        id: directionId, student, projectId, findingId: 'duration', dispositionId,
        action: 'correct-duration', revision: 2
      })
      implementation = { ...contract.dependencies[0], sha256 }
      append(buildId, implementer, 'Use offset-aware instants', {
        projectId, directionId, runId: buildId, implementer, implementation
      })
    },
    measure(contract) {
      const inputs = contract.cases.map(({ id, departure, arrival }) => ({ id, departure, arrival }))
      const outputs = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-', JSON.stringify(inputs)],
        { input: source, env: {}, encoding: 'utf8', timeout: 5000 }))
      append(runId, runner, 'Rerun both cases', { buildId, runId, runner, implementation, contract, outputs })
      return verifyFlight(contract, { authorized: true, runner: ({ id }) => outputs.find(row => row.id === id) })
    },
    save() {
      const bytes = JSON.stringify({ ...envelope, id, events })
      writeFileSync(path, bytes, { flag: 'wx', mode: 0o600 })
      console.log('Synthetic history SHA256 (retain separately):', hash(bytes))
    }
  }
}

export function reopenFlight(path, expected) {
  const bytes = readFileSync(path)
  if (hash(bytes) !== expected) throw Error('History pin mismatch')
  const packet = JSON.parse(bytes)
  using temp = mkdtempDisposableSync(join(tmpdir(), 'challenge-'))
  const { exported, traces } = replayPacket(packet, join(temp.path, 'history.sqlite'))
  if (!isDeepStrictEqual(exported, packet.events)) throw Error('Replay mismatch')
  const label = traces.find(t => t.finding.id === 'label')
  if (packet.projectId !== projectId || packet.revision !== 2 ||
      !label?.events.some(e => e.type === 'challenge' && e.actor === 'student') ||
      label.disposition?.payload.outcome !== 'overturned')
    throw Error('Expected the student challenge and local-date decision')
  const trace = traces.find(t => t.finding.id === 'duration')
  const result = checkArchivedFlightHandoff(trace, pins(packet.id))
  console.log('Synthetic CR-001 r2 | Reopened handoff:', result.status)
  if (result.status === 'blocked') {
    console.log('Reason:', result.reason ?? result.proof?.reason ?? 'Incomplete correction evidence')
    console.log('Next: node demo/challenge.mjs --record NEW_FILE from the repository root. Enter challenge, copy the new fix duration command, then enter rerun.')
  }
  for (const row of result.proof?.cases ?? [])
    console.log(row.id, row.actual.minutes, 'minutes | local day offset:', row.actual.days)
  if (result.status !== 'passed') process.exitCode = 1
}
