import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { evaluateBridgeHold } from '../packages/proof/bridge-hold.mjs'
import { heldObservation, reopenHold } from './card-handoff.mjs'

const doc = readFileSync(new URL('../skills/bridge-test-card/SKILL.md', import.meta.url), 'utf8')
const card = JSON.parse(doc.split('```json')[1].split('```')[0])
const hold = { supervisor: 'Synthetic supervisor', disposition: 'hold', instrument: 'Scale S1',
  conditions: 'Calibration pending', recordedAt: '2026-12-16T13:15:00.000Z' }

test('portable hold retains the exact scope and is not load evidence', () => {
  const saved = JSON.stringify(heldObservation(card, hold))
  const row = reopenHold(saved, card, hold)
  assert.deepEqual(row.contract, card.contract)
  assert.equal(row.revision, card.contract.revision)
  for (const [key, value] of Object.entries(hold)) assert.equal(row[key], value)
  assert.equal(row.authorization, 'not-granted')
  assert.equal(row.execution, 'not-run')
  assert.equal(row.result, 'not-run')
  assert.equal(evaluateBridgeHold(row).load.status, 'blocked')
})

test('reopen rejects substituted pins, cleared holds and invented outcomes', () => {
  const row = heldObservation(card, hold)
  for (const patch of [{ result: 'pass' }, { status: 'accepted' }, { execution: 'ran' },
    { disposition: 'released' }, { revision: 2 }, { instrument: 'Scale S2' },
    { supervisor: 'Other' }, { conditions: '' }, { contract: { ...row.contract, specimen: 'B' } }])
    assert.throws(() => reopenHold(JSON.stringify({ ...row, ...patch }), card, hold), /mismatch/)
  assert.throws(() => reopenHold(JSON.stringify(row), card, { ...hold, supervisor: 'Other' }), /mismatch/)
  assert.throws(() => heldObservation({ ...card, execution: 'ran' }, hold), /draft/)
  for (const patch of [{ disposition: 'released' }, { instrument: '' }, { supervisor: null }])
    assert.throws(() => heldObservation(card, { ...hold, ...patch }), /supervisor hold/)
})
