import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry'
import { planDisagreements } from './intelligence/paired-disagreement.mjs'

const properties = {
  cases: { type: 'array', items: { type: 'object' }, minItems: 1 },
  tuning: { type: 'array', items: { type: 'object' } },
  rubricPin: { type: 'string', pattern: '^[a-f0-9]{64}$' },
  baseline: { type: 'object' }, candidate: { type: 'object' }
}

function compare(input) {
  const { cases, tuning, rubricPin, baseline, candidate } = input
  if (Object.keys(input).some(k => !Object.hasOwn(properties, k))) throw TypeError('Unexpected trial field')
  const plan = planDisagreements(tuning, cases, rubricPin)
  const result = plan.ledger(baseline, candidate)
  if (!result.complete || result.excluded.length) throw TypeError('Require complete, held-out pairs')
  const { pin, paired, regressions } = result
  const before = result.baseline.scores
  const after = result.candidate.scores
  // Each paired difference of correctness indicators lies in [-1, 1].
  const delta = (after.correct - before.correct) / paired
  const radius = Math.sqrt(2 * Math.log(40) / paired)
  const interval = [Math.max(-1, delta - radius), Math.min(1, delta + radius)]
  return { source: 'synthetic', pin, rubricPin, paired, regressions,
    baseline: result.baseline, candidate: result.candidate, delta, interval,
    method: '95% Hoeffding bound for mean paired correctness change; assumes independent pairs' }
}

const tool = {
  name: 'iron_bird_compare_trials',
  label: 'Compare reviewer trials',
  description: 'Compare synthetic paired outcomes on one held-out roster and rubric. No promotion.',
  parameters: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
  async execute(_id, input) {
    const details = compare(input)
    const { baseline, candidate, paired, delta, interval, method, regressions, pin, rubricPin } = details
    const score = ({ revision, scores }) =>
      JSON.stringify(revision) + ': ' + scores.correct + '/' + paired + ' correct, ' + scores.abstained + ' abstained'
    const text = [
      'Synthetic only. ' + score(baseline) + ' → ' + score(candidate),
      'Correct per assigned case, change: ' + delta + '. ' + method + ': ' + JSON.stringify(interval),
      'Regressions: ' + JSON.stringify(regressions) + '. Inspect the pairs; no policy change.',
      'Roster: ' + pin + '. Rubric: ' + rubricPin
    ].join('\n')
    return { content: [{ type: 'text', text }], details }
  }
}

export default definePluginEntry({
  id: 'iron-bird-continuous-improvement', name: 'Iron Bird Continuous Improvement',
  description: tool.description,
  register(api) { api.registerTool(tool) }
})
