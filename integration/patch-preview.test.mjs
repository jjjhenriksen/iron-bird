import test from 'node:test'
import assert from 'node:assert/strict'
import { dryRunPatch } from './patch-base.mjs'
import { previewPatch } from './patch-preview.mjs'

const duration = 'flight/duration.mjs'
const calendar = 'calendar.mjs'
const brief = { projectId: 'demo', baseRevision: 1, allowedPaths: [duration] }
const base = { projectId: 'demo', revision: 1,
  files: Object.freeze({ [duration]: 'local subtraction', [calendar]: 'local labels' }) }
const fix = { ...base.files, [duration]: 'instant subtraction' }

test('duration is in scope; mixed calendar edit is visible', () => {
  const edit = { path: duration, kind: 'edit', inScope: true }
  assert.deepEqual(previewPatch(brief, base, fix), { changes: [edit], outsideScope: false })
  assert.deepEqual(previewPatch(brief, base, { ...fix, [calendar]: 'UTC labels' }), {
    changes: [{ path: calendar, kind: 'edit', inScope: false }, edit], outsideScope: true
  })
})

test('renames expose both paths and a shared prefix grants nothing', () => {
  const result = previewPatch(brief, base, { [duration]: fix[duration], [duration + '.bak']: '' })
  assert.deepEqual(result.changes, [
    { path: calendar, kind: 'delete', inScope: false },
    { path: duration, kind: 'edit', inScope: true },
    { path: duration + '.bak', kind: 'add', inScope: false }
  ])
})

test('reject stale briefs, foreign projects and ambiguous paths', () => {
  for (const patch of [{ baseRevision: 2 }, { projectId: 'other' }, { allowedPaths: ['../x'] }]) {
    assert.throws(() => previewPatch({ ...brief, ...patch }, base, fix), TypeError)
  }
  assert.throws(() => previewPatch(brief, base, { 'flight/../calendar.mjs': '' }), TypeError)
})

test('a valid dry run does not put unrelated edits in scope', () => {
  const changes = [{ path: duration, before: base.files[duration], after: fix[duration] }]
  const proposal = { projectId: base.projectId, baseRevision: base.revision, changes }
  const preview = () => previewPatch(brief, base, dryRunPatch(base, proposal))
  assert.equal(preview().outsideScope, false)
  changes.push({ path: calendar, before: base.files[calendar], after: 'UTC labels' })
  const mixed = preview()
  assert.equal(mixed.outsideScope, true)
  assert.deepEqual(mixed.changes.filter(change => !change.inScope),
    [{ path: calendar, kind: 'edit', inScope: false }])
})
