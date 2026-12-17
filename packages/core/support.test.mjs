import test from 'node:test'
import assert from 'node:assert/strict'
import { explainSupport } from './support.mjs'

const claim = { schemaVersion:1, projectId:'fixture', id:'fit', revision:2 }
const path = (id, status = 'sufficient') =>
  ({ ...claim, id, revision:1, claimId:claim.id, claimRevision:2, status })

test('either sufficient path survives withdrawal of the other, neither survives both', () => {
  for (const [a,b] of [['A','B'],['B','A']]) {
    const paths = [path(a), path(b)]
    const original = explainSupport(claim, paths)
    assert.equal(original.status, 'supported')
    const one = explainSupport(claim, [path(a,'withdrawn'), path(b)])
    assert.equal(one.status, 'supported')
    assert.deepEqual(one.remaining, [{ id:b, revision:1 }])
    assert.deepEqual(one.withdrawn, [{ id:a, revision:1 }])
    const both = explainSupport(claim, [path(a,'withdrawn'), path(b,'withdrawn')])
    assert.equal(both.status, 'unsupported')
    assert.deepEqual(both.remaining, [])
    assert.equal(original.remaining.length, 2)
  }
})

test('do not hide conflicting evidence or accept stale or duplicate paths', () => {
  const conflict = explainSupport(claim, [path('A'), path('B','contradicted')])
  assert.equal(conflict.status, 'disputed')
  assert.deepEqual(conflict.contradictions, [{ id:'B', revision:1 }])
  for (const patch of [{ id:'A' }, { claimRevision:1 }, { projectId:'other' },
    { claimId:'other' }, { status:'maybe' }]) {
    assert.throws(() => explainSupport(claim, [path('A'), { ...path('B'), ...patch }]), TypeError)
  }
})

test('a claim cannot count its own ID as a surviving support path', () => {
  for (const revision of [claim.revision, 1]) {
    const self = { ...path(claim.id), revision }
    assert.throws(() => explainSupport(claim, [path('A','withdrawn'), self]), TypeError)
  }
})
