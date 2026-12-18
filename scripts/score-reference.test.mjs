import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { scoreReference } from './score-reference.mjs'

const modelRevision = 'synthetic-1'
const bytes = Buffer.from(JSON.stringify({ modelRevision, rubric: 'binary-v1',
  cases: ['A','B','C','D','E'].map(id => ({ id, prompt: 'Check ' + id, expected: id === 'B' ? 'fail' : 'pass' })) }))
const planHash = createHash('sha256').update(bytes).digest('hex')
const reply = (id, text, finishReason = 'stop') => ({ modelRevision, planHash, id, text, finishReason })
const score = replies => scoreReference(bytes, planHash, replies)

test('retain every case in frozen order and separate all denominators', () => {
  const result = score([reply('D','pass','length'), reply('C','abstain'), reply('B','pass'), reply('A','pass')])
  assert.deepEqual(result.rows.map(r => r.outcome), ['correct','wrong','abstain','invalid','missing'])
  assert.deepEqual(result.counts, { correct: 1, wrong: 1, abstain: 1, invalid: 1, missing: 1 })
  assert.deepEqual([result.planned, result.received, result.answered], [5,4,2])
  assert.equal(score([]).counts.missing, 5)
})

test('truncated text or nonterminal metadata cannot earn credit', () => {
  for (const r of [reply('A','pas'), reply('A','pass','length'), reply('A','pass extra'),
    reply('A','pass',null)]) assert.equal(score([r]).counts.invalid, 1)
  assert.equal(score([reply('B','fail')]).counts.correct, 1)
})

test('reject changed reference, foreign and duplicate receipts', () => {
  assert.throws(() => scoreReference(Buffer.concat([bytes, Buffer.from(' ')]), planHash, []), /drift/)
  const a = reply('A','pass')
  for (const rows of [[a,a], [{ ...a, modelRevision: 'old' }], [{ ...a, planHash: 'old' }], [reply('X','fail')]])
    assert.throws(() => score(rows), /Unmatched/)
})
