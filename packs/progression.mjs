import { report } from './exercise.mjs'

// B uses a common clock. A adds different offsets and a date change.
// The stock report describes examples, not a learner's outcomes.
const basic = report.software.find(item => item.id === 'B')
const advanced = report.software.find(item => item.id === 'A')
if (!basic || !advanced) throw new Error('Missing flight exercise')
const prompt = ({ id, departure, arrival }) => ({ exerciseId: id, departure, arrival })

export function offerFlight(learnerId, outcomes = []) {
  if (typeof learnerId !== 'string' || !learnerId.trim() || !Array.isArray(outcomes))
    throw new TypeError('Supply a learner ID and an array of synthetic outcomes')

  const prerequisite = {
    learnerId, projectId: basic.projectId, revision: basic.revision, exerciseId: basic.id
  }
  const unlocked = outcomes.some(row =>
    row?.status === 'passed' &&
    Object.entries(prerequisite).every(([key, value]) => row[key] === value))

  return {
    synthetic: true, prerequisite, unlocked,
    stage: unlocked ? 2 : 1,
    exercise: prompt(unlocked ? advanced : basic)
  }
}

if (import.meta.main) {
  const learner = 'demo-learner'
  const step = outcomes => ({ ...offerFlight(learner, outcomes), outcomes })
  const start = step([])
  const failed = { ...start.prerequisite, status: 'failed' }
  const unrelated = { ...failed, exerciseId: 'other', status: 'passed' }
  const retry = step([failed, unrelated])
  const next = step([...retry.outcomes, { ...failed, status: 'passed' }])
  console.log(JSON.stringify({ start, retry, next }, null, 2))
}
