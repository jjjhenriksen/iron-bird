import { inspectionPlan } from './inspection-plan.mjs'

const label = value => typeof value === 'string' && value.length && value.trim() === value

// One synthetic design snapshot per register. Keep the authority object private.
export function quarantineRegister(design, critical, assignments, authority) {
  if (!authority || typeof authority !== 'object') throw Error('Missing authority')
  const plan = inspectionPlan(design, critical, assignments)
  const failures = new Map()

  function validateSerial(serial) {
    if (!Number.isSafeInteger(serial) || serial < 0) throw TypeError('Invalid serial')
  }

  function state(serial) {
    validateSerial(serial)
    const records = [...failures.values()].filter(row => row.serial === serial)
    const status = !records.length ? 'unknown' :
      records.some(row => !row.disposition) ? 'quarantined' :
      records.some(row => row.disposition === 'reject') ? 'rejected' : 'accepted by disposition'
    return structuredClone({ synthetic: true, projectId: plan.projectId, designId: plan.designId,
      designRevision: plan.designRevision, serial, status, records })
  }

  function fail(serial, id, characteristic) {
    validateSerial(serial)
    const row = plan.rows.find(item => item.id === characteristic)
    if (!row || !label(id) || failures.has(id)) throw Error('Invalid or duplicate failure')
    failures.set(id, { id, serial, characteristic, revision: row.revision, disposition: null })
    return state(serial)
  }

  function dispose(actor, serial, id, disposition, rationale) {
    if (actor !== authority) throw Error('Disposition authority required')
    const row = failures.get(id)
    if (!row || row.serial !== serial || row.disposition !== null ||
        !['accept', 'reject'].includes(disposition) || !label(rationale))
      throw Error('Invalid disposition')
    failures.set(id, { ...row, disposition, rationale })
    return state(serial)
  }

  return Object.freeze({ fail, dispose, state })
}
