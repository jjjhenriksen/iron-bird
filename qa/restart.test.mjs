// Node 24: node --test qa/restart.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sqliteStore } from '../packages/core/storage.mjs'
import { openBlackBox } from '../packages/black-box/index.mjs'

function journey(t) {
  const dir = mkdtempDisposableSync(join(tmpdir(), 'ib-restart-'))
  t.after(() => dir.remove())
  let path = join(dir.path, 'trial.sqlite')
  // Keep generated Proof IDs and timestamps outside both stores as the oracle.
  let expected = []
  function run(action) {
    const output = execFileSync(process.execPath, ['--input-type=module', '-e',
      `import { phase } from './restart.mjs'
       const [, path, action, prior] = process.argv
       console.log(JSON.stringify(phase(path, action, JSON.parse(prior)) ?? []))`,
      path, action, JSON.stringify(expected)], { cwd: import.meta.dirname, stdio: 'pipe' })
    expected = JSON.parse(output)
  }
  function omit(id) {
    const source = sqliteStore(path)
    path = join(dir.path, 'partial.sqlite')
    const copy = sqliteStore(path)
    const box = openBlackBox({ path })
    try {
      for (const { manifest } of source.events('synthetic-restart')) {
        copy.write(manifest, manifest.revision - 1)
      }
      const partial = expected.filter(row => row.id !== id)
      assert.equal(partial.length, expected.length - 1)
      assert.equal(box.importJSON(JSON.stringify(partial)), partial.length)
    } finally {
      box.close()
      copy.close()
      source.close()
    }
  }
  run('start')
  return { omit, run }
}

test('synthetic dispute survives restart, stale marking and fresh inspection', t => {
  const { run } = journey(t)
  run('resume')
  run('replay')
  t.diagnostic('Local Core, Proof, invalidation and Black Box only. Not run: native plugin handoff, hosted Review Board challenge, panel recovery or physical inspection.')
})

for (const [id, action, reason] of [
  ['dispute', 'resume', 'dispute history changed'],
  ['recheck', 'replay', 'revision history changed']
]) {
  test('missing ' + id + ' fails ' + action, t => {
    const { omit, run } = journey(t)
    if (action === 'replay') run('resume')
    omit(id)
    assert.throws(() => run(action), error => error.status === 1 && error.stderr.toString().includes(reason))
  })
}
