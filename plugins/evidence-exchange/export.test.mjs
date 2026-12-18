import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import plugin, { exportEvidence } from './index.mjs'

const digest = value => createHash('sha256').update(value).digest('hex')
const first = { projectId: 'rig', revision: 1, id: 'a', source: 'bench', actor: 'team',
  mode: 'synthetic', content: '3 °C\n' }
const second = { ...first, id: '../b', source: 'simulation', content: '4 °C' }
const request = { projectId: 'rig', revision: 1, ids: ['../b', 'a'], records: [first, second] }

test('tool returns only selected records, in requested order, with exact UTF-8 pins', async () => {
  let tool
  plugin.register({ registerTool(value) { tool = value } })
  assert.equal(tool.name, 'iron_bird_export_evidence')
  const other = { ...first, content: 'excluded', actor: 'excluded' }
  const records = [{ ...other, projectId: 'peer' }, { ...other, revision: '1' },
    ...request.records, { ...other, id: 'sibling' }]
  const { details } = await tool.execute('local', { ...request, records })
  assert.deepEqual(details, exportEvidence(request))
  assert.doesNotMatch(JSON.stringify(details), /excluded/)
  const { bundle: { manifest, files }, manifestSha256 } = details
  assert.deepEqual(files, { 'evidence-1.txt': second.content, 'evidence-2.txt': first.content })
  assert.deepEqual(JSON.parse(manifest), { version: 1, mode: 'synthetic', projectId: 'rig',
    revision: 1, entries: [
      { id: '../b', source: 'simulation', actor: 'team', path: 'evidence-1.txt', sha256: digest(second.content) },
      { id: 'a', source: 'bench', actor: 'team', path: 'evidence-2.txt', sha256: digest(first.content) }
    ] })
  assert.equal(digest(manifest), manifestSha256)
  const changed = exportEvidence({ ...request, records: [first, { ...second, content: second.content + 'x' }] })
  assert.notEqual(changed.manifestSha256, manifestSha256)
})

test('no default, partial, ambiguous or expanded scope', () => {
  for (const patch of [{ ids: [] }, { ids: ['a', 'a'] }, { ids: [' '] }, { projectId: '' },
    { revision: 0 }, { tenant: 'extra' }, { records: [first] }, { records: [first, second, first] }])
    assert.throws(() => exportEvidence({ ...request, ...patch }))
})

test('reject selected records without synthetic provenance or with undeclared fields', () => {
  for (const patch of [{ mode: 'live' }, { actor: '' }, { source: null }, { content: {} }, { extra: 'x' }])
    assert.throws(() => exportEvidence({ ...request, records: [first, { ...second, ...patch }] }), /synthetic/)
})
