import assert from 'node:assert/strict'
import { flightDemo, inspectionDemo } from './index.mjs'

const flight = flightDemo()
const bench = inspectionDemo()
assert.equal(flight.before.status, 'failed')
assert.equal(flight.after.status, 'passed')
assert.equal(bench.before.status, 'inconclusive')
assert.equal(bench.after.status, 'accepted')
assert.equal(bench.pending.needsObservation, true)
