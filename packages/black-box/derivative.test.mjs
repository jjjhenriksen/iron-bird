import test from 'node:test'
import assert from 'node:assert/strict'
import { openBlackBox, memoryProvider, sqliteProvider } from './index.mjs'
import { exportRationales } from './derivative.mjs'

for (const provider of [memoryProvider, () => sqliteProvider(':memory:')]) {
  test((provider.name || 'sqlite') + ': export only approved decision text without altering history', t => {
    const box = openBlackBox({ provider:provider() })
    t.after(() => box.close())
    const marker = 'PRIVATE-FIXTURE'
    const rationale = 'Recheck after substitution'
    const decision = {
      schemaVersion:1, projectId:marker, id:marker, revision:1, type:'decision',
      actor:marker, source:marker, timestamp:'2026-12-16T12:00:00Z',
      payload:{ text:marker, alternatives:[marker], rationale, detail:{ note:marker } }
    }
    box.append(decision)
    box.append({ ...decision, id:'other', payload:{ ...decision.payload, rationale:marker } })
    const before = box.exportJSON(marker)
    const output = exportRationales(box, marker, new Map([[marker, rationale]]))
    assert.deepEqual(JSON.parse(output), { kind:'decision-rationales', derivative:true, rationales:[rationale] })
    assert.ok(!output.includes(marker))
    assert.throws(() => box.importJSON(output))
    assert.deepEqual(JSON.parse(exportRationales(box, marker, new Map())).rationales, [])
    for (const id of ['other','missing']) {
      assert.throws(() => exportRationales(box, marker, new Map([[marker,rationale],[id,rationale]])),
        /Approval does not match decision/)
    }
    assert.ok(before.includes(marker))
    assert.equal(box.exportJSON(marker), before)
  })
}
