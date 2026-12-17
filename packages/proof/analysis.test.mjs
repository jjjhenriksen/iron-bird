import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluateAnalysis } from './analysis.mjs'

const pins = {
  schemaVersion: 1, projectId: 'synthetic', revision: 2, method: 'static equilibrium',
  assumptions: ['rigid support'], inputs: ['load-case-B'], limitations: ['no fatigue'],
  unit: 'kN', author: 'fixture', source: 'globalThis.analysisRan = true'
}
const contract = { ...pins, id: 'peak-load', maximum: 8 }
const record = { ...pins, id: 'report', contractId: contract.id,
  recordedAt: '2026-12-16T13:30:00Z', value: 8 }
const check = patch => evaluateAnalysis(JSON.stringify(contract), JSON.stringify({ ...record, ...patch }))

test('#101 compare the reported value without running its source', () => {
  const match = JSON.parse(JSON.stringify(check({})))
  assert.equal(match.status, 'accepted')
  assert.deepEqual(match.analysis, record)
  assert.deepEqual(match.contract, contract)
  assert.equal(match.executed, false)
  assert.equal(check({ value: 9 }).status, 'rejected')
  assert.equal(globalThis.analysisRan, undefined)
})

test('#101 block every mismatched pin or missing field', () => {
  for (const [key, value] of Object.entries({ ...pins, contractId: contract.id })) {
    const other = Array.isArray(value) ? ['different'] : String(value) === '2' ? '2' : 'other'
    assert.equal(check({ [key]: other }).status, 'blocked', key)
  }
  for (const key of Object.keys(record)) assert.equal(check({ [key]: undefined }).status, 'blocked', key)
  for (const patch of [{ recordedAt: '2026-02-30T00:00:00Z' }, { value: '8' },
    { id: contract.id }, { maximum: 99 }, { status: 'passed' }]) {
    assert.equal(check(patch).status, 'blocked')
  }
})

test('#101 parse JSON only and refuse incomplete criteria', () => {
  const json = JSON.stringify(contract)
  for (const input of ['not JSON', 'null', { get value() { assert.fail('read accessor') } }]) {
    assert.equal(evaluateAnalysis(json, input).status, 'blocked')
  }
  assert.throws(() => evaluateAnalysis('{}', JSON.stringify(record)), TypeError)
})

// Substitute after serialization so the fixture itself cannot round the pin.
const raw = (data, token) => JSON.stringify(data).replace('"revision":2', '"revision":' + token)
const compare = (left, right) => evaluateAnalysis(raw(contract, left), raw(record, right))

test('#101 block lossy report revisions', () => {
  for (const token of ['2.0000000000000001', '19999999999999999e-16']) {
    assert.equal(compare('2', token).status, 'blocked')
  }
})

test('#101 refuse lossy contract revisions', () => {
  assert.throws(() => compare('2.0000000000000001', '2'), TypeError)
})

test('#101 preserve exact numeric and string pins without coercion', () => {
  for (const token of ['2', '2.00', '20e-1']) assert.equal(compare('2', token).status, 'accepted')
  assert.equal(compare('"B"', '"B"').status, 'accepted')
  assert.equal(compare('2', '"2"').status, 'blocked')
  assert.equal(compare('2', '3').status, 'blocked')
})
