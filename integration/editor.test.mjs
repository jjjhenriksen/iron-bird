import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { registerProjectConversation } from './conversation.mjs'

const project = { schemaVersion:1, id:'settings', projectId:'synthetic', revision:1, name:'Bench' }
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'project-editor-'))
  t.after(() => rmSync(dir, { recursive:true, force:true }))
  const source = join(dir, 'input.json')
  const destination = join(dir, 'new.json')
  writeFileSync(source, JSON.stringify(project))
  const run = input => spawnSync(process.execPath, ['editor.mjs', source, destination],
    { input, encoding:'utf8', cwd:import.meta.dirname, timeout:5000 })
  return { source, destination, run }
}

test('keyboard edit exports exactly the confirmed conversation file', t => {
  const { source, destination, run } = fixture(t)
  const saved = run('Flight bench\nSAVE\n')
  assert.equal(saved.status, 0, saved.stderr)
  assert.match(saved.stdout, /Preview: "Flight bench"/)
  let command
  registerProjectConversation({ registerCommand(entry) { command = entry } })
  const preview = command.handler({ args:'preview ' + JSON.stringify({ ...project, name:'Flight bench' }) })
  const args = preview.text.split('Reply with /project ')[1]
  const expected = command.handler({ args }).text
  assert.equal(readFileSync(destination, 'utf8'), expected)
  assert.equal(JSON.parse(expected).name, 'Flight bench')
  assert.equal(readFileSync(source, 'utf8'), JSON.stringify(project))
  assert.equal(run('Replacement\nSAVE\n').status, 1)
  assert.equal(readFileSync(destination, 'utf8'), expected)
})

test('no export on cancellation, end of input or protected settings', t => {
  const { source, destination, run } = fixture(t)
  for (const keys of ['\n', 'New\n', 'New\nno\n']) {
    assert.match(run(keys).stdout, /Cancelled/)
    assert.equal(existsSync(destination), false)
  }
  writeFileSync(source, JSON.stringify({ ...project, minimum:1 }))
  const blocked = run('New\nSAVE\n')
  assert.equal(blocked.status, 1)
  assert.match(blocked.stderr, /project setting: minimum/)
  assert.equal(existsSync(destination), false)
})
