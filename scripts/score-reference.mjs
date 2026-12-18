import { createHash } from 'node:crypto'

const verdicts = ['pass', 'fail']
const text = s => typeof s === 'string' && s.trim().length > 0

// Freeze the exact plan bytes before dispatch, independently of responses.
export function scoreReference(bytes, expectedHash, replies) {
  if (!Buffer.isBuffer(bytes) || createHash('sha256').update(bytes).digest('hex') !== expectedHash)
    throw Error('Reference drift')
  const { modelRevision, rubric, cases } = JSON.parse(new TextDecoder('utf8', { fatal: true }).decode(bytes))
  if (!text(modelRevision) || rubric !== 'binary-v1' || !Array.isArray(cases) || !cases.length)
    throw Error('Invalid reference')
  const ids = new Set()
  for (const { id, prompt, expected } of cases) {
    if (!text(id) || !text(prompt) || !verdicts.includes(expected) || ids.has(id))
      throw Error('Invalid case')
    ids.add(id)
  }
  const received = new Map()
  for (const reply of replies) {
    if (reply.modelRevision !== modelRevision || reply.planHash !== expectedHash ||
        !ids.has(reply.id) || received.has(reply.id)) throw Error('Unmatched reply')
    received.set(reply.id, reply)
  }
  const counts = { correct: 0, wrong: 0, abstain: 0, missing: 0, invalid: 0 }
  const rows = cases.map(({ id, expected }) => {
    const reply = received.get(id)
    let outcome = 'missing'
    if (reply) {
      const answer = reply.text
      if (reply.finishReason !== 'stop') outcome = 'invalid'
      else if (answer === 'abstain') outcome = 'abstain'
      else if (!verdicts.includes(answer)) outcome = 'invalid'
      else outcome = answer === expected ? 'correct' : 'wrong'
    }
    counts[outcome]++
    return { id, outcome }
  })
  return { modelRevision, rubric, planHash: expectedHash, rows, counts,
    planned: cases.length, received: received.size, answered: counts.correct + counts.wrong }
}
