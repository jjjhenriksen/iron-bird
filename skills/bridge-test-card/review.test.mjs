import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { reviewDraft } from './review.mjs'

const text = readFileSync(new URL('SKILL.md', import.meta.url), 'utf8')
const card = JSON.parse(text.split('```json')[1].split('```')[0])
const limits = { authorization: 'not-granted', runReadiness: 'blocked', execution: 'not-run' }

function blocked(patch, gap) {
  const result = reviewDraft({ ...card, ...patch })
  assert.deepEqual(result, { draft: 'blocked', gaps: [gap], ...limits })
}

test('complete synthetic draft is not a run, permission or result', () => {
  assert.deepEqual(reviewDraft(card), { draft: 'complete for review', gaps: [], ...limits })
  assert.deepEqual(card.contract, {
    projectId: 'synthetic-stick-bridge', contractId: 'load', revision: 1,
    specimen: 'A', adhesive: 'glue-1', cure: 'cured',
    spanMm: 500, supports: 'simple', placement: 'midspan',
    minimumGrams: 20000, minimumMs: 60000,
    failure: 'loss of support before the required duration'
  })
  assert.equal(card.recordedAt, '2026-12-16T13:00:00Z')
  assert.match(text, /stick-bridge, revision A.*\nnot an identity mapping/)
  for (const key of ['observation', 'result', 'verdict']) assert.ok(!(key in card))
})

test('missing or unqualified supervision blocks draft review', () => {
  for (const oversight of [undefined, {}, { ...card.oversight, role: 'observer' },
    { ...card.oversight, coverage: '' }, { ...card.oversight, canStop: false }]) {
    blocked({ oversight }, 'oversight')
  }
})

test('missing, incomplete or empty stop conditions block draft review', () => {
  for (const stopConditions of [undefined, [], card.stopConditions.slice(1),
    ['stop', 'stop', 'stop'], ['a', 'b', ' ']]) blocked({ stopConditions }, 'stop conditions')
  blocked({ response: '' }, 'stop conditions')
})

test('a status edit cannot authorize a run', () => {
  for (const patch of [{ authorization: 'granted' }, { runReadiness: 'ready' },
    { execution: 'passed' }, { kind: 'hold' }]) blocked(patch, 'plan boundary')
  blocked({ contract: undefined }, 'contract')
  blocked({ evidenceRequest: '' }, 'documentation')
})
