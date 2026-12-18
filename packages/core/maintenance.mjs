import { isDeepStrictEqual } from 'node:util'
import { diffConfiguration } from './configuration-diff.mjs'

const count = n => Number.isSafeInteger(n) && n >= 0
const day = 86400000

function midnight(date) {
  const time = Date.parse(date)
  if (typeof date !== 'string' || date.length !== 10 || !Number.isFinite(time) ||
      new Date(time).toISOString() !== date + 'T00:00:00.000Z')
    throw RangeError('Expected a UTC calendar date')
  return time
}

export function maintenanceStatus(designs, service, asOf, reading) {
  const { serial, date, cycles } = service
  const { baseline } = diffConfiguration(designs, service.design, service.design)
  const { days, cycleLimit } = JSON.parse(designs.read(baseline).text).maintenance ?? {}
  const start = midnight(date)
  const now = midnight(asOf)
  if (!count(serial) || !count(days) || !days || !count(cycleLimit) || !cycleLimit || now < start)
    throw RangeError('Invalid maintenance schedule')
  const deadline = start + days * day
  if (deadline > Date.UTC(9999, 11, 31)) throw RangeError('Calendar limit overflow')
  const dueCycles = count(cycles) ? cycles + cycleLimit : null
  if (dueCycles !== null && !count(dueCycles)) throw RangeError('Cycle limit overflow')

  const known = dueCycles !== null && reading?.serial === serial &&
    isDeepStrictEqual(reading.design, baseline) && reading.date === asOf &&
    count(reading.cycles) && reading.cycles >= cycles
  const triggers = []
  if (now >= deadline) triggers.push('calendar')
  if (known && reading.cycles >= dueCycles) triggers.push('cycles')
  return { synthetic: true, baseline, serial, asOf, dueCycles,
    dueDate: new Date(deadline).toISOString().slice(0, 10),
    counterKnown: known, triggers, status: triggers.length ? 'due' : known ? 'current' : 'unknown' }
}
