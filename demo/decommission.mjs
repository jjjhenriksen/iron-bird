import { isDeepStrictEqual } from 'node:util'
import { specimenAt } from '../packages/core/installations.mjs'
import { serviceDecisions, retirementTrace } from './service.mjs'

// One display per shuttle demo, with a complete ledger for its design.
export function retireDisplay(box, register, history, serial, at) {
  const decisions = serviceDecisions()
  const retirement = decisions.pop()
  if (!isDeepStrictEqual(box.replay(retirement.projectId), decisions))
    throw Error('Expected the five prior shuttle decisions')
  const state = register.state(serial)
  if (state.projectId !== retirement.projectId || state.designId !== 'display' ||
      state.designRevision !== 1 || state.serial !== serial ||
      !['accepted by disposition', 'rejected'].includes(state.status) ||
      !state.records.length || state.records.some(r => r.serial !== serial ||
        !['accept', 'reject'].includes(r.disposition)))
    throw Error('Missing disposition or wrong register')

  specimenAt(history, 'display', at) // validate the entire installation history
  const specimenId = 'display-' + serial
  const intervals = history.filter(row => row.specimenId === specimenId)
  if (!intervals.length || intervals.some(row => row.removedAt === null || row.removedAt > at))
    throw Error('Confirmed removal required')

  retirement.payload.unit = { specimenId, at, intervals, state }
  box.append(retirement)
  return retirementTrace(box)
}
