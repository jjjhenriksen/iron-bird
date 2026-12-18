import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { flight } from './scenarios.mjs'

export function flightHandoffFixture() {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'handoff-'))
  const { projectId, history } = flight(join(dir.path, 'history.sqlite'))
  const [label, trace] = history.traces
  const pins = { projectId, authorized:true, student:'student', directionId:'choice',
    buildId:'build', runId:'check', implementer:'builder', runner:'verifier', sha256:'a'.repeat(64) }
  const after = trace.events.at(-1).payload.record
  const implementation = { id:'flight-implementation', revision:2, sha256:pins.sha256 }
  const direction = { id:'choice', student:'student', projectId, findingId:'duration',
    dispositionId:trace.disposition.id, action:'correct-duration', revision:2 }
  const build = { projectId, directionId:'choice', runId:'build', implementer:'builder', implementation }
  const rerun = { buildId:'build', runId:'check', runner:'verifier', implementation:{ ...implementation },
    contract:after.contract, outputs:after.cases.map(({ id, actual }) => ({ id, ...actual })) }
  return { events: history.exported, trace, label, pins, packet:{ direction, build, rerun } }
}
