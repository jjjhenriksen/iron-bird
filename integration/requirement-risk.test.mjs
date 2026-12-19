import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { requirementSource, reviewRequirementLink } from './requirement-risk.mjs'

async function host(t) {
  const root = mkdtempSync(join(tmpdir(), 'requirement-risk-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const sdk = join(root, 'node_modules/openclaw')
  mkdirSync(sdk, { recursive: true })
  writeFileSync(join(sdk, 'package.json'), '{"exports":{"./plugin-sdk/plugin-entry":"./entry.mjs"}}')
  writeFileSync(join(sdk, 'entry.mjs'), 'export const definePluginEntry = entry => entry')
  const tools = {}
  for (const name of ['requirements', 'risk']) {
    const dir = join(root, name)
    const build = new URL('../plugins/' + name + '/build.mjs', import.meta.url)
    execFileSync(process.execPath, [fileURLToPath(build), dir])
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
    const { default: plugin } = await import(pathToFileURL(join(dir, pkg.openclaw.extensions[0])))
    plugin.register({ registerTool(tool) { tools[tool.name] = tool } })
  }
  assert.deepEqual(Object.keys(tools), ['iron_bird_trace_requirement', 'iron_bird_risk_inspect'])
  return tools
}

async function fixture(t) {
  const tools = await host(t)
  async function trace(revision, id = 'R', projectId = 'bridge') {
    const pin = { schemaVersion: 1, projectId, revision: 1 }
    const result = await tools.iron_bird_trace_requirement.execute('trace', {
      answer: { ...pin, id: 'A', words: 'Limit deflection under load' },
      requirement: { ...pin, id, revision, quantity: 'deflection', condition: 'loaded',
        comparator: '<=', limit: 5, unit: 'mm', method: 'test' },
      design: { ...pin, id: 'D' }, evidence: []
    })
    return result.details
  }
  const original = await trace(2)
  const mode = { schemaVersion: 1, projectId: 'bridge', id: 'F', revision: 9 }
  const records = [{ ...mode, kind: 'mode', text: 'Excess deflection', next: [],
    source: requirementSource(original) }]
  const saved = JSON.stringify({ mode, records })
  const inspect = async () => (await tools.iron_bird_risk_inspect.execute('inspect', JSON.parse(saved))).details
  return { original, trace, inspect }
}

test('exact mode source resolves without verifying the requirement or accepting risk', async t => {
  const { original, inspect } = await fixture(t)
  assert.equal(original.rows[0].status, 'untested')
  const source = '["requirement/v1","bridge","R",2]'
  assert.deepEqual(reviewRequirementLink(original, await inspect()), {
    modeId: 'F', riskRevision: 9, source, expected: source, link: 'resolved', residualRisk: 'unresolved'
  })
})

test('a revised or unrelated requirement cannot advance the saved Risk source', async t => {
  const { trace, inspect } = await fixture(t)
  for (const args of [[3], ['2'], [2, 'S'], [2, 'R', 'other']]) {
    const current = await trace(...args)
    const review = reviewRequirementLink(current, await inspect())
    assert.equal(review.link, 'needs-review')
    assert.equal(review.source, '["requirement/v1","bridge","R",2]')
    assert.notEqual(review.expected, review.source)
    assert.equal(review.residualRisk, 'unresolved')
  }
})

test('a replayed row cannot bind a different draft to a saved mode', async t => {
  const { original, trace, inspect } = await fixture(t)
  const risk = await inspect()
  for (const args of [[3], ['2'], [2, 'S'], [2, 'R', 'other']]) {
    const mixed = { ...original, draft: (await trace(...args)).draft }
    assert.throws(() => reviewRequirementLink(mixed, risk), /draft pins/)
    assert.throws(() => requirementSource(mixed), /draft pins/)
  }
  assert.equal(reviewRequirementLink(original, risk).link, 'resolved')
})

test('a replay cannot turn a source review into a risk decision', async t => {
  const { original, trace, inspect } = await fixture(t)
  const risk = await inspect()
  const { residualRisk, ...missing } = risk
  assert.equal(residualRisk, 'unresolved')
  for (const requirements of [original, await trace(3)]) {
    for (const replay of [missing, { ...risk, residualRisk: 'accepted' }, { ...risk, residualRisk: true }])
      assert.throws(() => reviewRequirementLink(requirements, replay), /residual risk/)
    assert.equal(reviewRequirementLink(requirements, risk).residualRisk, 'unresolved')
  }
})

test('source review requires an independent Risk snapshot revision', async t => {
  const { original, trace, inspect } = await fixture(t)
  const { revision, ...missing } = await inspect()
  assert.equal(revision, 9)
  const revised = await trace(3)
  for (const requirements of [original, revised]) {
    assert.throws(() => reviewRequirementLink(requirements, missing), /Risk snapshot revision/)
    for (const invalid of [null, false, 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, '   '])
      assert.throws(() => reviewRequirementLink(requirements, { ...missing, revision: invalid }),
        /Risk snapshot revision/)
  }
  const tagged = { ...missing, revision: '9' }
  const review = reviewRequirementLink(original, tagged)
  assert.equal(review.riskRevision, '9')
  assert.equal(review.link, 'resolved')
  assert.equal(reviewRequirementLink(revised, tagged).link, 'needs-review')
})

test('matching omissions or invalid revisions cannot create a requirement source', async t => {
  const { original, inspect } = await fixture(t)
  const risk = await inspect()
  for (const revision of [undefined, null, false, 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, '   ']) {
    const replay = structuredClone(original)
    for (const pin of [replay.draft, replay.rows[0]]) {
      if (revision === undefined) delete pin.revision
      else pin.revision = revision
    }
    assert.throws(() => requirementSource(replay), /requirement revision/)
    assert.throws(() => reviewRequirementLink(replay, risk), /requirement revision/)
  }
})

test('matching invalid identities cannot identify a requirement source', async t => {
  const { original, inspect } = await fixture(t)
  const risk = await inspect()
  for (const key of ['projectId', 'id']) {
    for (const value of [undefined, null, 42, false, '', '   ']) {
      const replay = structuredClone(original)
      for (const pin of [replay.draft, key === 'id' ? replay.rows[0] : replay]) {
        if (value === undefined) delete pin[key]
        else pin[key] = value
      }
      assert.throws(() => requirementSource(replay), /source identity/)
      assert.throws(() => reviewRequirementLink(replay, risk), /source identity/)
    }
  }
})

test('matching invalid mode IDs cannot resolve a requirement link', async t => {
  const { original, inspect } = await fixture(t)
  const risk = await inspect()
  for (const id of [undefined, null, false, 42, '', '   ']) {
    const replay = structuredClone(risk)
    if (id === undefined) {
      delete replay.modeId
      delete replay.paths[0].chain[0].id
    } else {
      replay.modeId = id
      replay.paths[0].chain[0].id = id
    }
    assert.throws(() => reviewRequirementLink(original, replay), /Risk mode ID/)
  }
  assert.equal(reviewRequirementLink(original, risk).link, 'resolved')
})
