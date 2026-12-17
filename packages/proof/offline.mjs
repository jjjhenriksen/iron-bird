// Emit a local synthetic result to stdout. The caller controls retention.
// No archive connection, receipt or durability guarantee.
import { flightDemo } from './index.mjs'

const { before, after } = flightDemo()
console.log(JSON.stringify({ source: 'synthetic flight demo', archived: false, before, after }))
