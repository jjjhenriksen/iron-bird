import { explainSupport } from '../packages/core/support.mjs'

// Synthetic learning worksheet. The caller pins the test and both source
// revisions independently. Text is supplied, not authenticated or adjudicated.
export function causeSheet({ test, accounts, check }, pins) {
  const support = explainSupport(test, accounts)
  if (test.synthetic !== true || test.projectId !== pins.projectId ||
      test.id !== pins.id || test.revision !== pins.revision)
    throw TypeError('Expected pinned synthetic test')
  if (accounts.length !== 2 || support.remaining.length !== 1 ||
      support.contradictions.length !== 1)
    throw TypeError('Expected opposing accounts')
  const fields = [test.statement, test.scope, check?.observation, check?.owner]
  for (const row of accounts) {
    if (!(pins.sources instanceof Map) || pins.sources.get(row.id) !== row.revision)
      throw TypeError('Unpinned source revision')
    fields.push(row.author, row.source, row.result, row.hypothesis, row.prediction)
  }
  if (!fields.every(value => typeof value === 'string' && value.trim()))
    throw TypeError('Incomplete worksheet')
  for (const field of ['hypothesis', 'prediction']) {
    if (new Set(accounts.map(row => row[field].trim().toLowerCase())).size !== 2)
      throw TypeError('Expected distinct rival explanations and predictions')
  }
  return structuredClone({ test, accounts, status: support.status,
    nextCheck: { observation: check.observation, owner: check.owner, execution: 'not-run' } })
}
