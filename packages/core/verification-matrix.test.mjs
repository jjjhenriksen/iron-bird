import test from 'node:test'
import assert from 'node:assert/strict'
import { verificationMatrix } from './verification-matrix.mjs'

const pin = (id, revision = 2) => ({ schemaVersion: 1, projectId: 'bench', id, revision })
const design = pin('fixture')
const plan = ['mass', 'span', 'load'].map(id => ({ ...pin(id), method: 'test' }))
const result = (id, requirement, extra = {}) => ({
  ...pin(id, 1), design, requirement, method: 'test', outcome: 'pass', ...extra
})

test('retain every planned row and separate old evidence from current passes', () => {
  const mass = result('m', pin('mass'))
  const span = result('s', pin('span'), { design: pin('fixture', 1) })
  const other = result('l', pin('load'), { method: 'inspection' })
  const rows = verificationMatrix(design, plan, [mass, span, other]).rows
  assert.deepEqual(rows.map(row => row.status), ['verified', 'stale', 'untested'])
  assert.equal(rows[0].current[0].id, 'm')
  assert.deepEqual(rows[1].current, [])
  assert.equal(rows[1].stale[0].designRevision, 1)
  assert.equal(rows[2].method, 'test')
  assert.deepEqual(rows[2].current, [])
  const fresh = result('new', pin('span'))
  const updated = verificationMatrix(design, plan, [span, fresh]).rows[1]
  assert.equal(updated.status, 'verified')
  assert.equal(updated.stale.length, 1)
})

test('require exact pins and never let a passing result hide conflicting outcomes', () => {
  const row = (...items) => verificationMatrix(design, plan, items).rows[0]
  const pass = result('ok', pin('mass'))
  assert.equal(row(result('old', pin('mass', '2'))).status, 'stale')
  assert.equal(row({ ...pass, design: pin('other') }).status, 'untested')
  for (const outcome of ['fail', 'blocked', 'inconclusive']) {
    assert.equal(row(result('gap', pin('mass'), { outcome }), pass).status, 'unresolved')
  }
  assert.equal(row().status, 'untested')
  assert.throws(() => row(pass, pass), TypeError)
  assert.throws(() => row({ ...pass, projectId: 'other' }), TypeError)
  assert.throws(() => row({ ...pass, outcome: 'unknown' }), TypeError)
  assert.throws(() => verificationMatrix(design, [...plan, plan[0]], []), TypeError)
})
