import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
function example(path) {
  const doc = read(path)
  const record = JSON.parse(doc.match(/^\{[^]*?^\}.*$|^\{.*\}$/m)[0])
  assert.equal(record.schemaVersion, 1)
  assert.ok(record.id && record.projectId && record.revision)
  return { doc, record }
}

test('standalone dispute distinguishes local dates from elapsed minutes', () => {
  const { record: c, doc } = example('iron-bird-challenge/SKILL.md')
  const { record: v, doc: lesson } = example('iron-bird-verification/SKILL.md')
  for (const text of [doc, lesson]) assert.match(text, /without plugins/)
  assert.deepEqual(c.counterevidence, v.inputs)
  const [a,b] = v.inputs.map(Date.parse)
  assert.equal((b-a)/60000, v.expected)
  assert.equal(new Date(a).getUTCDate(), new Date(b).getUTCDate())
  const [start,end] = v.inputs.map(s => Date.parse(s.slice(0,10)))
  assert.equal((end-start)/86400000, 1)
  assert.match(c.reason, /\+1 day/)
  assert.equal(c.status, 'disputed')
  assert.ok(c.injected && c.wouldChange)
  assert.notEqual(v.expected, v.observed)
  assert.equal(v.status, 'failed')
  assert.match(v.validation, /unknown.*comprehension/)
  assert.match(lesson, /common clock/)
})

test('role handoffs separate advice from changes', () => {
  const review = example('../templates/reviewer.md')
  const work = example('../templates/implementation.md')
  assert.match(review.doc, /read-only/)
  assert.match(review.doc, /Never implement, merge/)
  assert.match(work.doc, /A finding is not direction/)
  assert.match(work.doc, /The student merges/)
  assert.equal(work.record.baseRevision, review.record.revision)
  assert.ok(review.record.findings && work.record.changes)
})

import { execFileSync } from 'node:child_process'
import { mkdtempDisposableSync, renameSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

for (const name of ['experiment', 'fault-tree', 'uncertainty']) {
  test(name + ' worksheet runs outside the source tree', t => {
    const dir = mkdtempDisposableSync(join(tmpdir(), 'worksheet-'))
    t.after(() => dir.remove())
    const dest = join(dir.path, name)
    const run = (...args) => execFileSync(process.execPath, args, { cwd:dir.path, stdio:'pipe' })
    const stage = () => run(join(import.meta.dirname, 'stage-worksheet.mjs'), name, dest)
    stage()
    assert.throws(stage, /EEXIST/)
    const check = () => run(join(dest, 'method.test.mjs'))
    check()
    const helper = 'worksheet-envelope.test-support.mjs'
    assert.equal(readFileSync(join(dest, helper), 'utf8'), read(helper))
    renameSync(join(dest, helper), join(dir.path, helper))
    assert.throws(check, /ERR_MODULE_NOT_FOUND/)
  })
}
