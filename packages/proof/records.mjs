import { randomUUID } from 'node:crypto'

export function nonblank(value) {
  return typeof value === 'string' && value.trim().length > 0
}

export function envelope(projectId, id, revision) {
  if (!nonblank(projectId) || !nonblank(id) ||
      !(nonblank(revision) || (Number.isSafeInteger(revision) && revision > 0))) {
    throw new TypeError('Invalid project, id or revision')
  }
  return { schemaVersion: 1, id, projectId, revision }
}

export function result(contract, status, reason, data = {}) {
  const { id, projectId, revision } = contract
  return structuredClone({
    ...envelope(projectId, randomUUID(), revision),
    contractId: id, contractRevision: revision, contract,
    dependencies: [{ id, revision }, ...contract.dependencies],
    source: id, author: 'Proof', recordedAt: new Date().toISOString(),
    status, reason, ...data
  })
}

// Keep original evidence available for history; never execute a runner here.
export function invalidate(results, changes) {
  return results.map(record => {
    const changed = changes.filter(change => {
      envelope(change.projectId ?? record.projectId, change.id, change.revision)
      return (change.projectId === undefined || change.projectId === record.projectId) &&
        record.dependencies.some(dep => dep.id === change.id && dep.revision !== change.revision)
    })
    if (!changed.length || record.status === 'stale') return record
    return {
      ...record, status: 'stale', previousStatus: record.status, previousReason: record.reason,
      reason: 'Dependency changed: ' + changed.map(c => c.id).join(', '),
      changes: structuredClone(changed)
    }
  })
}
