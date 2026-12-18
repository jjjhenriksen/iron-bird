import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createCheckride } from '../packages/checkride/index.mjs'

const required = ['A', 'B']
const spec = { schemaVersion: 1, id: 'review', projectId: 'fixture', revision: 1,
  scope: 'timing', reviewers: required.map(id => ({ id, kind: 'agent' })) }
const pin = '0'.repeat(64)

function* orders(rest) {
  if (!rest) yield ''
  for (const action of new Set(rest)) {
    for (const tail of orders(rest.replace(action, ''))) yield action + tail
  }
}

function compare(create, trace, withdrawing) {
  const board = create(spec, { required, pin })
  const ids = Object.fromEntries(board.sessions.map(s => [s.reviewerId, s.sessionId]))
  const deniedAt = new Date().toISOString()
  const sealed = new Set()
  let revealed = false, aborted = false
  for (const action of trace) {
    if (action === 'W') {
      const withdraw = () => board.withdraw(ids[withdrawing])
      if (revealed) assert.throws(withdraw, { message: 'expected sealed collection' }, trace)
      else {
        withdraw()
        aborted = true
      }
      continue
    }
    if (action === 'R') {
      if (aborted || revealed) {
        assert.throws(() => board.reveal(), { message: 'expected sealed collection' }, trace)
        continue
      }
      if (sealed.size < 2) {
        assert.throws(() => board.reveal(), { message: 'missing seals' }, trace)
      } else {
        const rows = board.reveal()
        assert.deepEqual(rows.map(r => r.id).sort(), required, trace)
        for (const { id, actor, payload } of rows) {
          assert.equal(actor, id, trace)
          assert.equal(payload.sessionId, ids[id], trace)
          assert.equal(payload.text, id, trace)
        }
        revealed = true
      }
      continue
    }

    const seat = action.toUpperCase()
    const peer = seat === 'A' ? 'B' : 'A'
    const hashes = seat === 'A' ? '123' : '456'
    const receipt = {
      taskId: ids[action === seat ? seat : peer], reviewerId: seat, revision: 1, pin,
      fresh: true, isolated: true, readOnly: true, peerAccess: 'denied', deniedAt,
      runHash: hashes[0].repeat(64), sessionHash: hashes[1].repeat(64),
      denialHash: hashes[2].repeat(64)
    }
    const deliver = () => board.seal(ids[seat], [{ id: action, text: action }], receipt)
    if (revealed || aborted) assert.throws(deliver, { message: 'expected sealed collection' }, trace)
    else if (sealed.has(seat)) assert.throws(deliver, { message: 'unknown or already sealed session' }, trace)
    else if (action !== seat) assert.throws(deliver, { message: 'receipt does not match pinned task' }, trace)
    else {
      deliver()
      sealed.add(seat)
    }
  }
  return revealed
}

async function premature() {
  const file = new URL('../packages/checkride/index.mjs', import.meta.url)
  const guard = 'seals.size === sessions.length'
  const source = readFileSync(file, 'utf8')
  assert.equal(source.split(guard).length, 2)
  const mutant = source.replace(guard, 'seals.size >= 1')
    .replaceAll("'./policy.mjs'", JSON.stringify(new URL('./policy.mjs', file).href))
  return (await import('data:text/javascript;base64,' + Buffer.from(mutant).toString('base64'))).createCheckride
}

test('pinned reveal matches two distinct valid seals across 1260 schedules', async () => {
  const create = process.env.IRON_BIRD_REVEAL_MUTANT === '1' ? await premature() : createCheckride
  const schedules = new Set(orders('aARABbB'))
  assert.equal(schedules.size, 1260)
  let disclosures = 0
  for (const trace of schedules) if (compare(create, trace)) disclosures++
  assert.equal(disclosures, 672)
})

test('withdrawal is terminal before reveal, including delayed retries', () => {
  const create = process.env.IRON_BIRD_IGNORE_WITHDRAW === '1'
    ? (...args) => ({ ...createCheckride(...args), withdraw() {} })
    : createCheckride
  const traces = new Set(orders('AABBWRR'))
  assert.equal(traces.size, 630)
  for (const seat of required) {
    let opened = 0
    for (const trace of traces) {
      // Probe the final state even when withdrawal was the last scheduled call.
      if (compare(create, trace + 'R', seat)) opened++
    }
    assert.equal(opened, 162, seat)
  }
})
