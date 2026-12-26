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

function journey(t, start = true) {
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
  const prefix = start ? run('start') : []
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

for (const cut of [0, 1, 2, 3]) {
  test('initial start returns the pinned receipt after commit ' + cut, t => {
    const { path, run } = journey(t, false)
    if (cut) assert.throws(() => run('start', [], cut), { signal: 'SIGKILL' })
    else run('start')
    const db = new DatabaseSync(path, { readOnly: true })
    const pin = db.prepare('SELECT * FROM initial_plan').get()
    const prefix = JSON.parse(pin.events)
    assert.equal(pin.step, cut || 3)
    assert.deepEqual(prefix.map(e => e.id), ['defect', 'dispute'])
    assert.equal(prefix[0].payload.result.id, pin.proof_id)
    assert.equal(prefix[0].payload.result.recordedAt, pin.proof_time)
    assert.deepEqual(db.prepare('SELECT body FROM black_box ORDER BY seq').all()
      .map(row => JSON.parse(row.body)), prefix.slice(0, pin.step - 1))
    db.close()
    assert.deepEqual(run('start', []), prefix)
    const before = readFileSync(path)
    assert.deepEqual(run('start', []), prefix)
    assert.deepEqual(readFileSync(path), before)
    const box = openBlackBox({ path })
    try { assert.deepEqual(box.replay('synthetic-restart'), prefix) } finally { box.close() }
    const full = run('resume', prefix)
    run('replay', full)
  })
}

for (const [kind, cut, sql] of [
  ['missing plan', 2, 'DELETE FROM initial_plan'],
  ['incomplete challenge', 2, "UPDATE initial_plan SET events=json_remove(events,'$[1]')"],
  ['changed identity', 1, "UPDATE initial_plan SET events=json_set(events,'$[0].payload.result.id','00000000-0000-4000-8000-000000000000')"],
  ['changed time', 1, "UPDATE initial_plan SET events=json_set(events,'$[0].payload.result.recordedAt','2025-01-01T00:00:00.000Z')"],
  ['foreign project', 1, "UPDATE ib_project_events SET project=json_quote('other')"],
  ['changed head', 2, "UPDATE ib_heads SET rev=2"],
  ['foreign finding', 2, "DROP TRIGGER black_box_update; UPDATE black_box SET project='other'"],
  ['altered finding', 2, "DROP TRIGGER black_box_update; UPDATE black_box SET body=json_set(body,'$.actor','other')"],
  ['lost committed challenge', 3, 'DROP TRIGGER black_box_delete; DELETE FROM black_box WHERE seq=2']
]) {
  test('initial retry refuses ' + kind + ' without mutation', t => {
    const { path, run } = journey(t, false)
    assert.throws(() => run('start', [], cut), { signal: 'SIGKILL' })
    const db = new DatabaseSync(path)
    try { db.exec(sql) } finally { db.close() }
    const before = readFileSync(path)
    assert.throws(() => run('start', []), error =>
      error.status === 1 && error.stderr.toString().includes('ERR_ASSERTION'))
    assert.deepEqual(readFileSync(path), before)
  })
}

for (const [name, table] of [['initial_project', 'ib_project_events'], ['initial_event', 'black_box']]) {
  for (const cut of [1, 2, 3]) {
    test('initial retry rejects replaced ' + name + ' after commit ' + cut, t => {
      const { path, run } = journey(t, false)
      assert.throws(() => run('start', [], cut), { signal: 'SIGKILL' })
      const db = new DatabaseSync(path)
      try {
        db.exec(`DROP TRIGGER ${name};
          CREATE TRIGGER ${name} AFTER INSERT ON ${table} BEGIN SELECT 1; END`)
      } finally { db.close() }
      const before = readFileSync(path)
      assert.throws(() => run('start', []), error =>
        error.status === 1 && error.stderr.toString().includes('initial receipt trigger changed'))
      assert.deepEqual(readFileSync(path), before)
    })
  }
}

for (const cut of ['schema', 'before-pin', 'after-ddl', 'before-release', 'after-release']) {
  test('initialization interrupted: ' + cut, t => {
    const { path, run } = journey(t, false)
    assert.throws(() => execFileSync(process.execPath, ['--input-type=module','-e',`
      import { phase } from './restart.mjs'
      import { DatabaseSync } from 'node:sqlite'
      const [, path, cut] = process.argv
      const exec = DatabaseSync.prototype.exec
      function stop(label) { if (cut === label) process.kill(process.pid, 'SIGKILL') }
      DatabaseSync.prototype.exec = function(sql) {
        if (/SAVEPOINT pin_start/.test(sql)) stop('before-pin')
        if (/RELEASE pin_start/.test(sql)) stop('before-release')
        const result = exec.call(this, sql)
        if (/CREATE TABLE/i.test(sql)) stop('schema')
        if (/SAVEPOINT pin_start/.test(sql)) stop('after-ddl')
        if (/RELEASE pin_start/.test(sql)) stop('after-release')
        return result
      }
      phase(path, 'start', [])
    `,path,cut], {cwd:import.meta.dirname,stdio:'pipe'}), {signal:'SIGKILL'})
    assert.throws(() => readFileSync(path), {code:'ENOENT'})
    const result = run('start', [])
    assert.deepEqual(result.map(e=>e.id), ['defect','dispute'])
    assert.deepEqual(run('start', []),result)
  })
}

import { truncateSync, symlinkSync, renameSync } from 'node:fs'
for (const damage of ['empty', 'linked']) {
  test('refuse ' + damage + ' initial history without regeneration', t => {
    const { path, run } = journey(t)
    const target = damage === 'empty' ? path : path + '.other'
    if (damage === 'empty') truncateSync(path, 0)
    else {
      renameSync(path, target)
      symlinkSync(target, path)
    }
    const before = readFileSync(target)
    assert.throws(() => run('start', []), error =>
      error.status === 1 && error.stderr.toString().includes('Restore the original fixture'))
    assert.deepEqual(readFileSync(target), before)
  })
}
