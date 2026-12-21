// Node 24: node --test qa/restart.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, mkdtempDisposableSync } from 'node:fs'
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
  function run(action, pin = expected, cut = 0) {
    const output = execFileSync(process.execPath, ['--input-type=module', '-e',
      `import { phase } from './restart.mjs'
       import { DatabaseSync } from 'node:sqlite'
       const [, path, action, prior, cut] = process.argv
       const exec = DatabaseSync.prototype.exec
       let commits = 0
       DatabaseSync.prototype.exec = function(sql) {
         const result = exec.call(this, sql)
         if (/^COMMIT/i.test(sql.trim()) && ++commits === Number(cut)) process.kill(process.pid, 'SIGKILL')
         return result
       }
       console.log(JSON.stringify(phase(path, action, JSON.parse(prior)) ?? []))`,
      path, action, JSON.stringify(pin), String(cut)], { cwd: import.meta.dirname, stdio: 'pipe' })
    expected = JSON.parse(output)
    return expected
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
  const prefix = run('start')
  return { omit, run, prefix, path }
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

function dissent(prefix, id = 'D1') {
  return { ...prefix[1], id, type: 'dissent', actor: 'fixture2',
    payload: { findingId: 'defect', text: 'Retain finding' } }
}

function append(path, rows) {
  const box = openBlackBox({ path })
  try {
    for (const row of rows) assert.equal(box.append(row), 1)
  } finally {
    box.close()
  }
}

for (const withDissent of [false, true]) {
  for (const cut of [1, 2, 3]) {
    test('recover commit ' + cut + ' with dissent=' + withDissent, t => {
      const { run, prefix, path } = journey(t)
      const extra = withDissent ? [dissent(prefix)] : []
      append(path, extra)
      const pin = [...prefix, ...extra]
      assert.throws(() => run('resume', pin, cut), { signal: 'SIGKILL' })
      const db = new DatabaseSync(path, { readOnly: true })
      const plan = JSON.parse(db.prepare('SELECT events FROM restart_plan').get().events)
      db.close()
      const box = openBlackBox({ path })
      assert.deepEqual(box.replay('synthetic-restart'), plan.slice(0, pin.length + cut - 1))
      box.close()
      const full = run('resume', pin)
      assert.deepEqual(full, plan)
      assert.deepEqual(full.slice(0, pin.length), pin)
      assert.deepEqual(full.slice(pin.length).map(row => row.id), ['obsolete', 'recheck'])
      run('replay', full)
      assert.deepEqual(run('resume', pin), full)
      run('replay', full)
    })
  }
}

for (const kind of ['missing', 'altered', 'reordered', 'foreign', 'unexpected', 'short', 'swapped']) {
  test('reject ' + kind + ' prefix before any correction write', t => {
    const { run, prefix, path } = journey(t)
    const d = dissent(prefix)
    const e = dissent(prefix, 'D2')
    const pin = {
      reordered: [...prefix, d, e], foreign: [...prefix, { ...d, projectId: 'other' }],
      unexpected: prefix, short: prefix.slice(0, 1), swapped: [...prefix].reverse()
    }[kind] ?? [...prefix, d]
    append(path, { altered: [{ ...d, actor: 'changed' }], reordered: [e, d], unexpected: [d] }[kind] ?? [])
    const before = readFileSync(path)
    assert.throws(() => run('resume', pin), error =>
      error.status === 1 && /dispute history changed|unexpected events before correction|AssertionError/.test(error.stderr))
    assert.deepEqual(readFileSync(path), before)
  })
}

test('a conflicting disposition after interruption stops recovery without writing', t => {
  const { run, prefix, path } = journey(t)
  assert.throws(() => run('resume', prefix, 1), { signal: 'SIGKILL' })
  const db = new DatabaseSync(path, { readOnly: true })
  const obsolete = JSON.parse(db.prepare('SELECT events FROM restart_plan').get().events)[2]
  db.close()
  append(path, [{ ...obsolete, actor: 'changed' }])
  const before = readFileSync(path)
  assert.throws(() => run('resume', prefix), error =>
    error.status === 1 && error.stderr.toString().includes('revision history changed'))
  assert.deepEqual(readFileSync(path), before)
})

for (const field of ['id', 'recordedAt']) {
  test('reject changed planned Proof ' + field + ' before appending the correction', t => {
    const { run, prefix, path } = journey(t)
    const pin = [...prefix, dissent(prefix)]
    append(path, pin.slice(2))
    assert.throws(() => run('resume', pin, 1), { signal: 'SIGKILL' })
    const db = new DatabaseSync(path)
    try {
      const plan = JSON.parse(db.prepare('SELECT events FROM restart_plan').get().events)
      const proof = plan.at(-1).payload.result
      proof[field] = field === 'id' ? crypto.randomUUID()
        : new Date(Date.parse(proof.recordedAt) + 1000).toISOString()
      assert.equal(db.prepare('UPDATE restart_plan SET events=? WHERE id=1').run(JSON.stringify(plan)).changes, 1)
    } finally {
      db.close()
    }
    const before = readFileSync(path)
    assert.throws(() => run('resume', pin), error =>
      error.status === 1 && error.stderr.toString().includes('correction plan changed'))
    assert.deepEqual(readFileSync(path), before)
  })
}
