import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { browserCase, checkBrowser } from './browser.mjs'

const contract = browserCase('fixture', 2)
const sample = { kind:'browser', runId:'synthetic', contract, viewport:contract.viewport,
  target:'arrival-day', visibleText:'+1 day' }
const digest = trace => createHash('sha256').update(trace).digest('hex')
function compare(change = {}, policy = {}) {
  const trace = JSON.stringify({ ...sample, ...change })
  return checkBrowser(contract, { authorized:true, executed:true, kind:'browser',
    runId:'synthetic', sha256:digest(trace), ...policy }, trace)
}

test('synthetic trace comparison distinguishes an incorrect label from absent evidence', () => {
  const record = compare()
  assert.equal(record.status, 'passed')
  assert.equal(record.sha256, digest(JSON.stringify(sample)))
  assert.equal(compare({ visibleText:'same day' }).status, 'failed')
  assert.equal(compare({ visibleText:undefined }).status, 'blocked')
})

test('no browser, mock, changed viewport or recycled trace cannot verify arrival', () => {
  assert.equal(checkBrowser(contract).status, 'blocked')
  for (const policy of [{ authorized:false }, { executed:false }, { kind:'mock' },
    { sha256:digest('different') }, { runId:'new' }])
    assert.equal(compare({}, policy).status, 'blocked')
  for (const change of [{ kind:'mock' }, { viewport:{ width:375, height:667 } },
    { target:'departure-day' }, { contract:browserCase('fixture', 1) }])
    assert.equal(compare(change).status, 'blocked')
})
