import { isDeepStrictEqual } from 'node:util'
import { validateEnvelope } from './index.mjs'

function port(record, direction) {
  validateEnvelope(record)
  const { min, max } = record
  if (record.direction !== direction || !Number.isFinite(min) || !Number.isFinite(max) || min > max)
    throw TypeError('Expected ordered finite ' + direction + ' range')
  return structuredClone(record)
}

// Scale the JSON decimal, not a floating-point product near the boundary.
function decimal(value, unit) {
  const [mantissa, power = '0'] = String(value).split('e')
  const [whole, fraction = ''] = mantissa.split('.')
  return { digits: BigInt(whole + fraction),
    exponent: Number(power) - fraction.length + (unit === 'V' ? 3 : 0) }
}

export function checkInterface(output, input) {
  const producer = port(output, 'output')
  const consumer = port(input, 'input')
  if (producer.projectId !== consumer.projectId || producer.id === consumer.id)
    throw TypeError('Expected distinct ports in one project')
  const ports = { producer, consumer }
  if (![producer, consumer].every(p => ['V', 'mV'].includes(p.unit)))
    return { ...ports, status: 'unresolved', reason: 'unknown unit' }

  const bounds = [producer, consumer].flatMap(p => [decimal(p.min, p.unit), decimal(p.max, p.unit)])
  const scale = Math.min(...bounds.map(b => b.exponent))
  const [low, high, floor, ceiling] = bounds.map(b => b.digits * 10n ** BigInt(b.exponent - scale))
  const violations = []
  if (low < floor) violations.push('below minimum')
  if (high > ceiling) violations.push('above maximum')
  return { ...ports, status: violations.length ? 'incompatible' : 'compatible', violations }
}

export function isCurrentInterface(result, output, input) {
  return isDeepStrictEqual(result, checkInterface(output, input))
}
