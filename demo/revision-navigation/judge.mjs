// One synthetic measurement; no persistent state or host calls.
const sample = { specimen: 'S1', length: 10040, maximum: 10050 }
export const scope = 'Bench A1 · ' + sample.specimen + ' · ' + sample.length +
  ' µm measured · ' + sample.maximum + ' µm maximum'

export function walkthrough() {
  let events = []
  return action => {
    if (action === 'reset') events = []
    else if (action === 'replay') {
      if (!events.length) throw Error('Nothing to replay')
    } else {
      if (!['S1', 'S2'].includes(action)) throw Error('Unknown specimen')
      events.push(action !== sample.specimen
        ? 'S2 · Transfer refused. The reading belongs to S1. Measure S2 separately.'
        : 'S1 · Comparison allowed. ' + (sample.length <= sample.maximum
          ? 'Within the stated limit by ' + (sample.maximum - sample.length) + ' µm.'
          : 'Above the stated limit.'))
    }
    return action === 'replay' ? events.slice() : events.slice(-1)
  }
}
