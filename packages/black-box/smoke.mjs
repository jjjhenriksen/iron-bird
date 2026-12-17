import assert from 'node:assert/strict'
import { openBlackBox, memoryProvider } from './index.mjs'

const box = openBlackBox({ provider: memoryProvider() })
box.append({
  schemaVersion: 1, id: 'd1', projectId: 'bench', revision: 'B',
  actor: 'engineer', source: 'inspection', timestamp: '2026-12-16T12:00Z',
  type: 'decision', payload: {
    text: 'Remeasure S1', alternatives: ['Accept nominal reading'],
    rationale: 'Expanded interval overlaps upper limit.',
  },
})
assert.equal(box.replay('bench')[0].payload.text, 'Remeasure S1')
box.close()
