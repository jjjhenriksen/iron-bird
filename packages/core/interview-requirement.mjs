import { validateEnvelope } from './index.mjs'

const comparisons = new Map([
  ['<=', (x, limit) => x <= limit],
  ['<', (x, limit) => x < limit],
  ['>=', (x, limit) => x >= limit],
  ['>', (x, limit) => x > limit]
])
const present = value => typeof value === 'string' && value.trim().length > 0

// Explicit transcription, not interpretation of stakeholder intent.
export function draftRequirement(answer, proposal) {
  validateEnvelope(answer)
  validateEnvelope(proposal)
  const { projectId, id, revision, words } = answer
  if (!present(words) || proposal.projectId !== projectId || proposal.id === id)
    throw TypeError('Expected a distinct draft and its source answer in one project')

  const gaps = ['quantity', 'unit', 'condition'].filter(key => !present(proposal[key]))
  if (!comparisons.has(proposal.comparator)) gaps.push('comparator')
  if (!Number.isFinite(proposal.limit)) gaps.push('limit')
  const source = { schemaVersion: 1, projectId, id, revision, words }
  const { quantity = null, unit = null, condition = null, comparator = null, limit = null } = proposal
  return {
    schemaVersion: 1, projectId, id: proposal.id, revision: proposal.revision,
    source, quantity, unit, condition, comparator, limit, gaps,
    status: gaps.length ? 'incomplete' : 'draft'
  }
}

export function evaluateDraft(draft, currentAnswer, sample) {
  const rule = draftRequirement(draft.source, draft)
  validateEnvelope(currentAnswer)
  if (['projectId', 'id', 'revision', 'words'].some(key => rule.source[key] !== currentAnswer[key]))
    throw RangeError('Stale interview source')
  if (rule.gaps.length) throw TypeError('Incomplete draft: ' + rule.gaps.join(', '))
  if (['projectId', 'id', 'revision', 'quantity', 'unit', 'condition'].some(key => sample[key] !== rule[key])
      || !Number.isFinite(sample.value)) throw TypeError('Sample outside draft scope')
  return comparisons.get(rule.comparator)(sample.value, rule.limit)
}
