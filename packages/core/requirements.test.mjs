import { test } from 'node:test'
import assert from 'node:assert/strict'
import { requirementsIndex } from './requirements.mjs'

const n = 'need:access@1', a = 'criterion:width@1', b = 'criterion:height@1'
const c = 'check:measure@1', r = 'result:table@1'
const row = (ref, links = [], active = true) => ({ ref, links, active })
const shared = [row(n), row(a, [n]), row(b, [n]), row(c, [a, b]), row(r, [c])]

test('shared check preserves both paths in both directions independent of row order', () => {
  const index = requirementsIndex([...shared].reverse())
  const paths = [[n, a, c, r], [n, b, c, r]]
  assert.deepEqual(index.forward(n), paths)
  assert.deepEqual(index.backward(r), paths.map(path => path.reverse()))
  assert.deepEqual(index.covered, [a, b])
  index.forward(n)[0].pop()
  assert.equal(index.forward(n)[0].length, 4)
})

test('obsolete links remain inspectable without covering replacement or orphan criteria', () => {
  const next = 'criterion:width@2'
  const index = requirementsIndex([row(n), row(a, [n], false), row(next, [n]),
    row(b), row(c, [a]), row(r, [c])])
  assert.deepEqual(index.backward(r), [[r, c, a, n]])
  assert.deepEqual(index.downstream(n), [a, next])
  assert.deepEqual(index.upstream(next), [n])
  assert.deepEqual(index.covered, [])
  assert.deepEqual(index.gaps, [next, b])
})

test('missing exact check revision flags dangling result even alongside valid evidence', () => {
  const other = 'result:extra@1', missing = 'check:measure@2'
  const index = requirementsIndex([...shared, row(other, [missing])])
  assert.deepEqual(index.dangling, [[missing, other]])
  assert.deepEqual(index.backward(other), [])
  assert.throws(() => requirementsIndex([...shared, row(r)]))
  assert.throws(() => requirementsIndex([row(r, [a])]))
  assert.throws(() => requirementsIndex([row('need:access')]))
})
