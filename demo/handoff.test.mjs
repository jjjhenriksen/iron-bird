import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { flightHandoffFixture } from '../integration/handoff-fixture.mjs'
import { compareHandoff } from './handoff.mjs'

test('CLI separates a false pass, a verified correction and absent direction', () => {
  const cli = fileURLToPath(new URL('./handoff.mjs', import.meta.url))
  const output = execFileSync(process.execPath, [cli], { encoding:'utf8' })
  const [scope, wrong, corrected, blocked] = output.trim().split('\n\n')
  assert.match(scope, /CR-001 .*Synthetic flight .*revision 2 .*run check/)
  assert.match(scope, /No live run or merge authority/)
  assert.match(wrong, /Reported: passed .*Handoff: failed\nA: 405 min/)
  assert.match(corrected, /Reported: passed .*Handoff: passed\nA: 225 min, local day 1 .*\nB: 225 min, local day 0 /)
  assert.match(blocked, /Handoff: blocked\nStudent direction missing. Proof not run/)
  for (const row of [wrong, corrected, blocked]) assert.match(row, /\nNext: .+/)
})

test('the same reported pass changes verdict when only the local label changes', () => {
  const { trace, pins, packet } = flightHandoffFixture()
  packet.rerun.status = 'passed'
  const compare = () => compareHandoff(trace, pins, packet)
  assert.match(compare(), /Handoff: passed/)
  packet.rerun.outputs[1].days = 1
  assert.match(compare(), /Handoff: failed[\s\S]*Mismatch: B local date label/)
})

test('missing rerun shows the blocked decision and next step instead of throwing', () => {
  const { trace, pins, packet } = flightHandoffFixture()
  const { direction, build } = packet
  for (const incomplete of [{ direction, build }, { direction, build, rerun:null }]) {
    const output = compareHandoff(trace, pins, incomplete)
    assert.match(output, /^Reported: rerun missing \| Handoff: blocked\nImplementation link mismatch\nNext: Stop and resolve/)
    assert.doesNotMatch(output, /passed|minutes| min,/)
  }
  assert.match(compareHandoff(trace, pins, packet), /Handoff: passed/)
})
