import test from 'node:test'
import assert from 'node:assert/strict'
import { dryRunPatch } from './patch-base.mjs'

const files = Object.freeze({ duration: 'local', calendar: 'unchanged' })
const base = { projectId: 'flight', revision: 'A', files }
const edit = { path: 'duration', before: 'local', after: 'instant' }
const patch = { projectId: 'flight', baseRevision: 'A', changes: [edit] }

test('dry run on A refuses B with the same file table', () => {
  assert.deepEqual(dryRunPatch(base, patch), { duration: 'instant', calendar: 'unchanged' })
  assert.throws(() => dryRunPatch({ ...base, revision: 'B' }, patch), /base mismatch/)
  assert.equal(files.duration, 'local')
})

test('project and typed revision must match without coercion', () => {
  assert.throws(() => dryRunPatch(base, { ...patch, projectId: 'other' }), /base mismatch/)
  assert.throws(() => dryRunPatch({ ...base, revision: 1 },
    { ...patch, baseRevision: '1' }), /base mismatch/)
})

test('a stale, missing or repeated second target leaves no partial changes', () => {
  for (const path of ['calendar', 'missing', 'duration']) {
    const changes = [edit, { path, before: 'instant', after: 'wrong' }]
    assert.throws(() => dryRunPatch(base, { ...patch, changes }), /context mismatch/)
    assert.equal(files.duration, 'local')
  }
})

test('matching invalid revisions do not establish a patch base', () => {
  for (const revision of [undefined, null, '', '  ', 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => dryRunPatch({ ...base, revision },
      { ...patch, baseRevision: revision }), /base mismatch/)
  }
  assert.equal(dryRunPatch({ ...base, revision: 1 },
    { ...patch, baseRevision: 1 }).duration, 'instant')
})
