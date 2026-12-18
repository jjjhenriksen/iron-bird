import test from 'node:test'
import assert from 'node:assert/strict'
import { traceHazards } from './hazard-trace.mjs'

const mode = { schemaVersion: 1, projectId: 'cart', revision: 2, id: 'sensor' }
const rows = [
  ['sensor', 'mode', 'Sensor stuck clear', ['signal']],
  ['signal', 'effect', 'Controller receives no stop request', ['stop']],
  ['stop', 'hazard', 'Missed stop', ['guard']],
  ['guard', 'mitigation', 'Independent stop channel', ['trial']],
  ['trial', 'evidence', 'Synthetic trial: inconclusive', []]
].map(([id, kind, text, next]) => ({ ...mode, id, kind, text, next }))

test('trace a stuck sensor through a missed stop without asserting safety', () => {
  const [path] = traceHazards(mode, rows).paths
  assert.deepEqual(path.chain.map(node => node.text), rows.map(row => row.text))
  assert.equal(path.status, 'evidence-linked')
  const cut = rows.map(row => row.kind === 'hazard' ? { ...row, next: [] } : row)
  const [gap] = traceHazards(mode, cut).paths
  assert.equal(gap.status, 'uncontrolled')
  assert.equal(gap.chain.at(-1).text, 'Missed stop')
})

test('old or foreign links cannot complete a path; preserve sibling gaps', () => {
  const stale = rows.map(row => row.id === 'guard' ? { ...row, revision: '2' } : row)
  assert.equal(traceHazards(mode, stale).paths[0].status, 'uncontrolled')
  const foreign = rows.map(row => row.id === 'trial' ? { ...row, projectId: 'other' } : row)
  assert.equal(traceHazards(mode, foreign).paths[0].status, 'evidence-missing')
  const fork = rows.map(row => row.id === 'signal' ? { ...row, next: ['stop', 'lost'] } : row)
  const paths = traceHazards(mode, fork).paths
  assert.deepEqual(paths.map(p => p.status), ['evidence-linked', 'incomplete'])
  assert.equal(paths[1].target, 'lost')
})

test('reject duplicate IDs, absent roots and cycles', () => {
  assert.throws(() => traceHazards(mode, [...rows, rows[0]]), TypeError)
  assert.throws(() => traceHazards({ ...mode, revision: 1 }, rows), RangeError)
  assert.throws(() => traceHazards(mode, [{ ...rows[0], next: ['sensor'] }]), TypeError)
})
