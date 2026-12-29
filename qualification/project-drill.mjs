import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// One packaged tool call per process. Only SDK registration is stubbed.
const worker = `
  import { readFileSync } from 'node:fs'
  const { openclaw } = JSON.parse(readFileSync('./package.json', 'utf8'))
  const { default: plugin } = await import(openclaw.extensions[0])
  const { pluginConfig, input } = JSON.parse(readFileSync(0, 'utf8'))
  let tool
  plugin.register({ pluginConfig, registerTool: t => { tool = t } })
  if (tool.name !== 'iron_bird_preview_project') throw Error('Wrong Project tool')
  console.log(JSON.stringify(await tool.execute('synthetic', input)))
`

export function recall() {
  const root = mkdtempSync(join(tmpdir(), 'ib-practicum-'))
  try {
    const cwd = join(root, 'project')
    const sdk = join(root, 'node_modules/openclaw')
    mkdirSync(sdk, { recursive: true })
    writeFileSync(join(sdk, 'package.json'), '{"exports":{"./plugin-sdk/plugin-entry":"./stub.mjs"}}')
    writeFileSync(join(sdk, 'stub.mjs'), 'export const definePluginEntry = entry => entry')
    execFileSync(process.execPath, [join(import.meta.dirname, '../plugins/project/build.mjs'), cwd],
      { env: {}, stdio: 'pipe', timeout: 10000 })

    const database = join(root, 'practicum.sqlite')
    const pins = { projectId: 'kestrel-works', snapshotId: 'practicum' }
    const name = 'Demo A'
    function call(input, inspectionBinding) {
      const pluginConfig = { database, projectIds: [pins.projectId], inspectionBinding }
      return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', worker], {
        cwd, env: {}, input: JSON.stringify({ pluginConfig, input }), stdio: 'pipe', timeout: 10000
      }))
    }
    function lookup(revision) {
      const before = readFileSync(database)
      const opened = call({ action: 'open', name })
      assert.deepEqual(opened.details, { ...pins, revision })
      const result = call({ action: 'inspection', name })
      assert.ok(readFileSync(database).equals(before), 'Name lookup changed the database')
      const { inspection, ...match } = result.details
      assert.deepEqual(match, opened.details)
      return { revision: match.revision, inspection, text: result.content[0].text }
    }

    const created = call({ action: 'save', ...pins, name, revision: 0 }).details
    assert.equal(created.manifest.revision, 1)
    const scope = { specimenId: 'S1', designRevision: 'B', asBuilt: 'B', conditions: '20 C', dimension: 'width' }
    const criterion = { quantity: 'absolute width deviation from 10 mm', condition: '20 C',
      method: 'simulated inspection', unit: 'mm', comparator: '<=', limit: 0.05 }
    const observation = { ...scope, id: 'reading', source: 'Kestrel Works synthetic practicum',
      author: 'fixture', recordedAt: '2026-12-21T12:00Z', unit: 'mm', value: 10.05, expandedUncertainty: 0.01 }
    const saved = call({ action: 'recordInspection', name, expectedRevision: 1, criterionId: 'CR-002', observation },
      { ...pins, expectedRevision: 1, editToken: created.editToken, criterion,
        scope: { ...scope, nominal: 10, tolerance: 0.05 } }).details
    assert.equal(saved.revision, 2)
    const { proof } = saved.inspection
    assert.equal(proof.status, 'inconclusive')
    assert.deepEqual(proof.interval, [10.04, 10.06])
    assert.deepEqual(proof.allowed, [9.95, 10.05])

    const recalled = lookup(2)
    const { status, observation: o } = recalled.inspection
    assert.equal(status, proof.status)
    assert.ok(recalled.inspection.proofId === proof.id, 'Wrong saved result')
    assert.deepEqual(recalled.inspection.criterion, { id: 'CR-002', ...criterion })
    const reading = o.value + ' ± ' + o.expandedUncertainty + ' ' + o.unit
    assert.equal(reading, '10.05 ± 0.01 mm')
    assert.match(recalled.text, /version 2: saved result: inconclusive.*10\.05 ± 0\.01 mm.*CR-002.*does not verify/)

    // A separate edit decision, not a replay of the inspection with fresh pins.
    const { editToken } = call({ action: 'open', ...pins, revision: 2 }).details
    const updated = call({ action: 'save', ...pins, name, revision: 2, editToken }).details
    assert.equal(updated.manifest.revision, 3)
    const latest = lookup(3)
    assert.equal(latest.inspection, null)
    assert.match(latest.text, /version 3: No inspection saved at this version\. No earlier result used\./)
    assert.doesNotMatch(latest.text, /inconclusive|CR-002|10\.05/)

    const db = new DatabaseSync(database, { readOnly: true })
    try {
      const versions = db.prepare('SELECT count(*) AS n FROM ib_project_events').get().n
      const pairs = db.prepare('SELECT rev FROM ib_pairs').all()
      assert.equal(versions, 3)
      assert.deepEqual(pairs.map(row => row.rev), [2])
      return { name, created: created.manifest.revision, recalled: recalled.revision, status, reading,
        interval: proof.interval, allowed: proof.allowed, latest: latest.revision,
        latestInspection: latest.inspection, versions, inspections: pairs.length }
    } finally { db.close() }
  } finally { rmSync(root, { recursive: true, force: true }) }
}
