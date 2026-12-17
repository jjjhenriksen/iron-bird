import { openBlackBox, memoryProvider } from '../packages/black-box/index.mjs'

const projectId = 'synthetic-shuttle-alerts'
const stages = ['need', 'design', 'production', 'operation', 'maintenance', 'retirement']
const choices = [
  ['Notify riders of cancellations', 'Publish schedules only', 'Riders wait at closed stops.'],
  ['Use stop displays', 'Require a phone app', 'Not all riders have phones.'],
  ['Fit battery backups', 'Use mains power alone', 'Storms interrupt power.'],
  ['Show the last update time', 'Show only status', 'Riders need to spot stale notices.'],
  ['Replace weak batteries', 'Wait for failure', 'Backup time fell below one hour.'],
  ['Archive notices and remove displays', 'Keep displays powered', 'The route has closed.']
]

export function serviceDecisions() {
  return stages.map((stage, i) => {
    const [text, alternative, rationale] = choices[i]
    return { schemaVersion: 1, projectId, id: stage, revision: i + 1,
      actor: 'service-team', source: 'synthetic', timestamp: '2026-0' + (i + 1) + '-01T12:00Z',
      type: 'decision', payload: { stage, previous: stages[i - 1] ?? null,
        text, alternatives: [alternative], rationale } }
  })
}

// One decision per stage is specific to this example, not a project policy.
export function retirementTrace(box) {
  const events = box.replay(projectId)
  if (events.length !== stages.length || !events.every((event, i) =>
    event.type === 'decision' && event.id === stages[i] && event.revision === i + 1 &&
    event.payload.stage === stages[i] && event.payload.previous === (stages[i - 1] ?? null)))
    throw new Error('Incomplete or disconnected service history')
  return events
}

if (import.meta.main) {
  const box = openBlackBox({ provider: memoryProvider() })
  for (const event of serviceDecisions()) box.append(event)
  console.log('Shuttle alerts · synthetic service')
  for (const { id, payload } of retirementTrace(box))
    console.log(id + ': ' + payload.text + ' — ' + payload.rationale)
  box.close()
}
