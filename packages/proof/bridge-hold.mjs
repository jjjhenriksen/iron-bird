import { nonblank } from './records.mjs'
import { instant } from './inspection.mjs'

// CR-003 synthetic fixture. A hold covers one uninterrupted interval from
// loading to the reported end event. Bounds include measurement uncertainty.
const scope = Object.freeze({
  projectId: 'synthetic-stick-bridge', contractId: 'load', revision: 1,
  specimen: 'A', adhesive: 'glue-1', cure: 'cured',
  spanMm: 500, supports: 'simple', placement: 'midspan'
})
export const holdContract = Object.freeze({
  ...scope, minimumGrams: 20000, minimumMs: 60000,
  failure: 'loss of support before the required duration'
})

function interval(lower, upper) {
  return Number.isSafeInteger(lower) && Number.isSafeInteger(upper) &&
    lower >= 0 && lower <= upper
}

const fields = [...Object.keys(scope), 'kind', 'author', 'source', 'recordedAt',
  'supervised', 'continuous', 'end', 'minGrams', 'maxGrams', 'minMs', 'maxMs']

// A supplied observation, not authorization, authentication or a test runner.
export function evaluateBridgeHold(input) {
  const report = (status, reason, observation) => ({
    synthetic: true, contract: holdContract, load: { status, reason }, observation
  })
  const keys = input && Object.hasOwn(input, 'sampleTimesMs') ? [...fields, 'sampleTimesMs'] : fields
  if (!input || Object.getPrototypeOf(input) !== Object.prototype ||
      Reflect.ownKeys(input).length !== keys.length ||
      !keys.every(key => Object.hasOwn(Object.getOwnPropertyDescriptor(input, key) ?? {}, 'value'))) {
    return report('blocked', 'Supply one complete hold record.')
  }
  const record = Object.fromEntries(keys.map(key => [key, input[key]]))
  if (!Object.entries(scope).every(([key, value]) => record[key] === value)) {
    return report('blocked', 'Observation does not match the pinned specimen and conditions.')
  }
  if (record.kind !== 'hold' || record.supervised !== true || record.continuous !== true ||
      !nonblank(record.author) || !nonblank(record.source) || !Number.isFinite(instant(record.recordedAt)) ||
      !['supported', 'lost-support'].includes(record.end)) {
    return report('blocked', 'Require a sourced, supervised continuous observation with an end event.')
  }
  const { minGrams, maxGrams, minMs, maxMs } = record
  if (!interval(minGrams, maxGrams) || !interval(minMs, maxMs)) {
    return report('blocked', 'Supply ordered nonnegative integer bounds in grams and milliseconds.')
  }
  if (Object.hasOwn(record, 'sampleTimesMs')) {
    const times = record.sampleTimesMs
    const copy = []
    if (!Array.isArray(times) || times.length < 2) {
      return report('blocked', 'Supply hold sample times in milliseconds.')
    }
    for (let i = 0; i < times.length; i++) {
      const t = Object.getOwnPropertyDescriptor(times, i)?.value
      if (!Number.isSafeInteger(t) || (i === 0 ? t !== 0 : t <= copy[i - 1])) {
        return report('blocked', 'Require increasing sample times from zero.')
      }
      if (i && t - copy[i - 1] > 2000) {
        return report('blocked', 'Sample gap exceeds 2000 ms.')
      }
      copy.push(t)
    }
    if (copy.at(-1) < minMs || copy.at(-1) > maxMs) {
      return report('blocked', 'Last sample must fall within the reported end bounds.')
    }
    record.sampleTimesMs = copy
  }
  if (minGrams < holdContract.minimumGrams) {
    return report('inconclusive', 'The observed load may be below 20 kg.', record)
  }
  if (record.end === 'lost-support') {
    const early = maxMs < holdContract.minimumMs
    return {
      ...report(early ? 'rejected' : 'inconclusive', early
        ? 'Support was lost before 60 s. Cause unknown.'
        : 'Support was lost; review timing against the hold requirement.', record),
      cause: 'unknown'
    }
  }
  if (minMs < holdContract.minimumMs) {
    return report('inconclusive', 'Coverage does not establish a full 60 s hold.', record)
  }
  return report('accepted', 'Specimen A supported at least 20 kg for at least 60 s.', record)
}
