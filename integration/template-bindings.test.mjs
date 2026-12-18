import test from 'node:test'
import assert from 'node:assert/strict'
import { preflightDuties } from '../packages/checkride/duties.mjs'
import { loadTemplates as general } from '../templates/kit.mjs'
import { loadTemplates as specialists } from '../templates/specialists/kit.mjs'

// Disposable in-memory host. Only the template loaders and Checkride
// preflight are production code. No live identity, peer read or seal.
function fixture() {
  const seats = new Map()
  const grants = new Map()
  const install = (actor, prompt, action) => {
    const principal = 'fixture:' + actor
    seats.set(actor, { prompt, principal })
    grants.set(principal, new Set([action]))
  }
  const kit = general()
  install('author', kit.author, 'implement')
  install('verifier', kit.verifier, 'verify')
  install('reviewer', kit.reviewer, 'recommend')
  for (const [name, brief] of Object.entries(specialists()))
    install(name, kit.reviewer + '\n' + brief, 'recommend')
  return {
    seats, grants,
    attempt(actor, action) {
      const { principal } = seats.get(actor)
      return grants.get(principal)?.has(action) === true
    }
  }
}

function qualify(host) {
  const identities = new Map(Array.from(host.seats, ([actor, seat]) => [actor, seat.principal]))
  const reviewers = ['reviewer', ...Object.keys(specialists())]
  for (const safety of reviewers)
    preflightDuties({ design: 'author', safety, verification: 'verifier' }, identities)
  // Each triple can pass even if two reviewers share an account.
  assert.equal(new Set(identities.values()).size, identities.size, 'duplicate reviewer principal')
  assert.equal(host.attempt('author', 'implement'), true)
  assert.equal(host.attempt('verifier', 'verify'), true)
  for (const actor of [...reviewers, 'verifier'])
    assert.equal(host.attempt(actor, 'implement'), false, 'implementation grant: ' + actor)
  for (const actor of reviewers) assert.equal(host.attempt(actor, 'recommend'), true)
}

test('synthetic host imports general and specialist seats with distinct duties', () => {
  const host = fixture()
  assert.equal(host.seats.size, 17)
  assert.equal(host.attempt('incident-investigator', 'accept'), false)
  assert.equal(host.attempt('incident-investigator', 'verify'), false)
  assert.equal(host.attempt('formal-methods', 'accept'), false)
  assert.equal(host.attempt('formal-methods', 'verify'), false)
  assert.equal(host.attempt('configuration-custodian', 'accept'), false)
  assert.equal(host.attempt('configuration-custodian', 'verify'), false)
  assert.equal(host.attempt('metrologist', 'accept'), false)
  assert.equal(host.attempt('metrologist', 'verify'), false)
  assert.equal(host.attempt('supplier-quality', 'verify'), false)
  assert.equal(host.attempt('supplier-quality', 'accept'), false)
  for (const [actor, prompt] of Object.entries(general()))
    assert.equal(host.seats.get(actor).prompt, prompt)
  for (const [actor, brief] of Object.entries(specialists()))
    assert.equal(host.seats.get(actor).prompt, general().reviewer + '\n' + brief)
  qualify(host)
})

test('different actors resolving to one principal fail after import', () => {
  const host = fixture()
  host.seats.get('safety').principal = host.seats.get('author').principal
  assert.throws(() => qualify(host), /distinct principals required/)
  host.seats.get('safety').principal = host.seats.get('systems').principal
  assert.throws(() => qualify(host), /duplicate reviewer principal/)
})

test('effective implementation grants defeat unchanged reviewer prompts', () => {
  for (const actor of ['reviewer', ...Object.keys(specialists())]) {
    const host = fixture()
    host.grants.get(host.seats.get(actor).principal).add('implement')
    assert.throws(() => qualify(host), { message: /implementation grant:/ })
  }
})
