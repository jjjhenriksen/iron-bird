import { flightHandoffFixture } from '../integration/handoff-fixture.mjs'
import { checkFlightHandoff } from '../integration/handoff.mjs'

const next = {
  failed: 'Inspect the mismatch before requesting a student-directed correction.',
  passed: 'Inspect both cases. Only the student decides whether to merge.',
  blocked: 'Stop and resolve the missing or mismatched evidence with the student.'
}

export function compareHandoff(trace, pins, packet) {
  const { status, reason, proof } = checkFlightHandoff(trace, pins, packet)
  const reported = packet?.rerun == null ? 'rerun missing' : packet.rerun.status ?? 'not stated'
  const lines = [`Reported: ${reported} | Handoff: ${status}`]
  if (status === 'blocked') {
    lines.push(packet?.direction ? reason ?? proof.reason : 'Student direction missing. Proof not run.')
  } else {
    for (const { id, actual, expected } of proof.cases) {
      lines.push(`${id}: ${actual.minutes} min, local day ${actual.days} (expected ${expected.minutes} min, local day ${expected.days})`)
    }
    if (status === 'failed') lines.push(proof.reason)
  }
  lines.push('Next: ' + next[status])
  return lines.join('\n')
}

if (import.meta.main) {
  const { trace, pins, packet } = flightHandoffFixture()
  packet.rerun.status = 'passed'
  const wrong = structuredClone(packet)
  wrong.rerun.outputs[0].minutes = 405
  const { build, rerun } = packet
  console.log(`CR-001 | Synthetic flight | revision ${build.implementation.revision} | run ${pins.runId}`)
  console.log('Reopened history, duration finding upheld. No live run or merge authority.')
  for (const variant of [wrong, packet, { build, rerun }]) {
    console.log('\n' + compareHandoff(trace, pins, variant))
  }
}
