import test from 'node:test'
import assert from 'node:assert/strict'
import { openDesigns } from './design-fork.mjs'
import { diffConfiguration } from './configuration-diff.mjs'

const a = { projectId: 'synthetic', id: 'A', revision: 1 }
const fastener = { id: 'fastener', revision: 1 }
const sensor = { id: 'sensor', revision: 'S1' }
const frame = { id: 'frame', revision: 3 }
const manifest = (...components) => JSON.stringify({ components })
const root = { ...a, schemaVersion: 1, parent: null, text: manifest(sensor, fastener, frame) }

test('reopen pinned A1 and B2 despite later edits; preserve both histories', () => {
  const book = openDesigns([root])
  const fork = book.fork(a, 'B')
  book.edit(fork, manifest(frame, { ...fastener, revision: 2 }))
  const b = { ...a, id: 'B', revision: 2 }
  book.edit(a, manifest())
  book.edit(b, root.text)
  const saved = book.save()
  const reopened = openDesigns(JSON.parse(saved))
  assert.deepEqual(diffConfiguration(reopened, a, b), {
    baseline: a, candidate: b, changes: [
      { id: 'fastener', kind: 'changed', before: 1, after: 2 },
      { id: 'sensor', kind: 'removed', before: 'S1', after: null }
    ]
  })
  assert.deepEqual(reopened.read(a), root)
  assert.equal(reopened.save(), saved)
})

test('reordering is silent; additions and distinct revision types are visible', () => {
  const book = openDesigns([root])
  const reordered = book.edit(a, manifest(frame, fastener, sensor))
  assert.deepEqual(diffConfiguration(book, a, reordered).changes, [])
  const next = book.edit(reordered, manifest(sensor, frame, { ...fastener, revision: '1' },
    { id: 'bolt', revision: 1 }))
  assert.deepEqual(diffConfiguration(book, a, next).changes, [
    { id: 'bolt', kind: 'added', before: null, after: 1 },
    { id: 'fastener', kind: 'changed', before: 1, after: '1' }
  ])
})

test('reject unknown pins and invalid manifests on either side', () => {
  const book = openDesigns([root])
  for (const change of [{ projectId: 'other' }, { revision: 2 }, { id: 'B' }]) {
    assert.throws(() => diffConfiguration(book, a, { ...a, ...change }), /Unknown design/)
  }
  let last = a
  for (const text of ['{}', manifest(sensor, sensor), manifest({ ...sensor, id: ' ' }),
    manifest({ id: 'sensor' }), manifest({ ...sensor, revision: 0 })]) {
    last = book.edit(last, text)
    assert.throws(() => diffConfiguration(book, last, a), /component/)
    assert.throws(() => diffConfiguration(book, a, last), /component/)
  }
})
