import test from 'node:test'
import assert from 'node:assert/strict'
import { openDesigns } from './design-fork.mjs'

const a = { projectId: 'synthetic', id: 'A', revision: 1 }
const root = { ...a, schemaVersion: 1, text: 'Pratt', parent: null }

test('fork the exact earlier revision and reopen both after editing B', () => {
  const book = openDesigns([root])
  book.edit(a, 'Arch')
  const pin = { ...a }
  const b = book.fork(pin, 'B')
  pin.revision = 2
  assert.equal(b.text, 'Pratt')
  assert.throws(() => { b.parent.revision = 2 }, TypeError)
  const edited = book.edit(b, 'Warren')
  const reopened = openDesigns(JSON.parse(book.save()))
  assert.deepEqual(reopened.read(a), root)
  assert.equal(reopened.read({ ...a, revision: 2 }).text, 'Arch')
  assert.equal(reopened.read(b).text, 'Pratt')
  assert.equal(reopened.read(edited).text, 'Warren')
  assert.deepEqual(reopened.read(edited).parent, a)
})

test('unknown pins and duplicate names leave no draft', () => {
  const book = openDesigns([root])
  for (const patch of [{ id: 'X' }, { revision: 2 }, { revision: '1' }, { projectId: 'other' }])
    assert.throws(() => book.fork({ ...a, ...patch }, 'B'), /Unknown/)
  assert.throws(() => book.fork(a, 'A'), /taken/)
  assert.deepEqual(JSON.parse(book.save()), [root])
})

test('replay rejects dangling origins, changed copies and reparented edits', () => {
  const book = openDesigns([root])
  const updated = book.edit(a, 'Arch')
  const b = book.fork(a, 'B')
  const edit = book.edit(b, 'Warren')
  assert.throws(() => openDesigns([root, { ...b, parent: updated }]), /Unknown/)
  assert.throws(() => openDesigns([root, { ...b, text: 'Arch' }]), /copy/)
  assert.throws(() => openDesigns([root, updated, b, { ...edit, parent: updated }]), /change/)
})
