import assert from 'node:assert/strict'
import test from 'node:test'
import { navigationHref, resolveNavigation } from './navigation.mjs'

const a1 = { projectId: 'bench + 1', revision: 'A1' }
const a2 = { projectId: a1.projectId, revision: 'A2' }
const records = [a2, { ...a1, projectId: 'other' }, a1]

test('cross-view links round-trip the exact project and revision', () => {
  let state = a1
  for (const view of ['authoring', 'checkride', 'replay']) {
    state = resolveNavigation(navigationHref(state, view), records)
    assert.equal(state.record, a1)
    assert.equal(state.view, view)
  }
})

test('absent, ambiguous and foreign pins never fall through', () => {
  const href = navigationHref(a1, 'replay')
  assert.equal(resolveNavigation(href, records.slice(0, 2)).record, null)
  assert.equal(resolveNavigation(href, [...records, { ...a1 }]).record, null)
  assert.equal(resolveNavigation(href + '&revision=A2', records).record, null)
  assert.equal(resolveNavigation('?view=replay&revision=A1', records).record, null)
  assert.equal(resolveNavigation(navigationHref({ ...a1, revision: 'a1' }, 'replay'), records).record, null)
})
