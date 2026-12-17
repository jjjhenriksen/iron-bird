import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Read only the copied prompt; no plugin, repository lookup or skill loader.
function standalone(t) {
  const dir = mkdtempSync(join(tmpdir(), 'fmea-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const file = join(dir, 'SKILL.md')
  copyFileSync(new URL('SKILL.md', import.meta.url), file)
  const text = readFileSync(file, 'utf8')
  const [method, handoff] = text.split('## Optional handoff')
  assert.match(method, /without plugins/)
  assert.match(handoff, /manual mappings/)
  return JSON.parse(method.split('```json')[1].split('```')[0])
}

test('a single file supplies a portable risk row and competing explanations', t => {
  const row = standalone(t)
  assert.equal(row.schemaVersion, 1)
  assert.equal(row.mode, 'joint separation')
  for (const field of ['projectId', 'revision', 'author', 'source', 'recordedAt',
    'localEffect', 'systemEffect', 'existingControls']) assert.ok(row[field], field)
  assert.match(row.scope.function, /20 kg/)
  assert.match(row.risk.priority, /injury/)
  assert.match(row.risk.occurrence, /unknown/)
  assert.match(row.risk.detection, /undercured/)
  assert.equal(new Set(row.causes.map(c => c.hypothesis)).size, 2)
  assert.match(row.causes[0].challenge, /temperature/)
  assert.match(row.causes[1].challenge, /twist/)
  assert.deepEqual(JSON.parse(JSON.stringify(row)), row)
})

// Fixture invariant for this planning row, not a physical evidence evaluator.
function expectOpen({ id, scope, control, check, risk }) {
  assert.ok(id && control.id && check.id && control.owner && check.owner)
  assert.equal(control.modeId, id)
  assert.equal(control.checkId, check.id)
  assert.equal(check.controlId, control.id)
  assert.equal(check.specimen, scope.specimen, 'wrong specimen')
  assert.equal(control.status, 'proposed')
  assert.equal(check.status, 'open', 'unsupported disposition')
  assert.deepEqual(check.evidence, [], 'inherited evidence')
  assert.equal(risk.residual, 'unresolved')
  assert.match(check.criterion, /no J3 separation.*20 kg/)
  assert.match(check.next, /duration.*uncertainty.*cure log/)
}

test('a proposed control cannot supply a pass or reduce residual risk', t => {
  const row = standalone(t)
  expectOpen(row)
  row.check.status = 'passed'
  assert.throws(() => expectOpen(row), /unsupported disposition/)
  row.check.status = 'open'
  row.risk.residual = 'low'
  assert.throws(() => expectOpen(row), assert.AssertionError)
})

test('substitution needs its own obligation without A evidence', t => {
  const a = standalone(t)
  const b = structuredClone(a)
  b.scope = { ...a.scope, specimen: 'B', asBuilt: 'adhesive Y' }
  assert.throws(() => expectOpen(b), /wrong specimen/)
  b.id = 'F2'
  Object.assign(b.control, { id: 'C2', modeId: b.id, checkId: 'V2' })
  Object.assign(b.check, { id: 'V2', controlId: 'C2', specimen: 'B',
    next: a.check.next.replace('for A', 'for B'), evidence: ['A cure log'] })
  assert.throws(() => expectOpen(b), /inherited evidence/)
  b.check.evidence = []
  expectOpen(b)
  expectOpen(a)
})
