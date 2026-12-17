import test from 'node:test'
import assert from 'node:assert/strict'
import { issueLinks } from './gate.mjs'

test('require local issue references, not bare numbers or foreign links', () => {
  for (const body of ['', 'issue 1', 'other/repo#1', '#0', '#123x'])
    assert.throws(() => issueLinks(body))
  assert.deepEqual(issueLinks('Refs #1, #2\n#1'), ['1', '2'])
})
