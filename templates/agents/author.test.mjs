import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

// Current-format archive contract; no host, install, registry or YAML library.
function check(files, role, prompt) {
  const read = name => {
    assert.ok(files.get(name)?.trim(), 'Missing ' + name)
    return files.get(name)
  }
  assert.deepEqual(JSON.parse(read('package.json')), {
    name: '@iron-bird/' + role, version: '0.1.0', private: true, type: 'module',
    license: 'UNLICENSED', openclaw: { template: 'CLAW.md' }
  })
  assert.equal(read('profiles/openclaw.yml'), 'schemaVersion: 1\nagent: {}\nextensions: []\n')
  const [, header, instructions] = read('CLAW.md').match(/^---\n([\s\S]+?)\n---\n([\s\S]+)$/)
  const m = JSON.parse(header)
  const { name, description } = m.agent
  assert.ok(name && description && instructions.includes(description))
  const paths = ['examples/README.md', 'examples/example.json', 'reference/acceptance.md',
    'reference/workflow.md', 'templates/handoff.md']
  const bootstrap = ['AGENTS.md', 'IDENTITY.md']
  assert.deepEqual(m, {
    schemaVersion: 1,
    agent: { id: 'iron-bird-' + role, name, description,
      tools: { profile: 'minimal', alsoAllow: ['read'], fs: { workspaceOnly: true } } },
    categories: ['productivity'],
    workspace: {
      bootstrapFiles: Object.fromEntries(bootstrap.map(p => [p, { source: 'workspace/' + p }])),
      files: paths.map(path => ({ source: 'workspace/' + path, path }))
    },
    mcpServers: {}, skills: [], plugins: [], automations: []
  })
  const expected = ['CLAW.md', 'BOOTSTRAP.md', 'package.json', 'README.md', 'LICENSE',
    'ACCEPTANCE.md', 'SOURCES.md', 'profiles/openclaw.yml',
    ...[...bootstrap, ...paths].map(p => 'workspace/' + p)]
  assert.deepEqual([...files.keys()].sort(), expected.sort())
  expected.forEach(read)
  assert.ok(read('workspace/AGENTS.md').endsWith(prompt))
  assert.ok(read('workspace/IDENTITY.md').includes(m.agent.id))
  assert.ok(read('workspace/reference/workflow.md').includes(description))
  assert.ok(read('BOOTSTRAP.md').includes(name))
  const example = JSON.parse(read('workspace/examples/example.json'))
  assert.equal(example.role, role)
  assert.equal(example.synthetic, true)
  assert.ok(example.packet && example.revision && example.projectId)
  const acceptance = read('workspace/reference/acceptance.md')
  assert.match(acceptance, /Expected: .+\n\nControl: .+/)
  assert.ok(read('ACCEPTANCE.md').endsWith(acceptance))
  assert.match(instructions, /Students direct changes and personally merge/)
}

import { loadTemplates } from '../kit.mjs'

const root = import.meta.dirname
const role = 'author'
const prompts = loadTemplates()

test('author dispatch and standalone inventory', () => {
  assert.equal(Object.keys(prompts).length, 3)
  const installed = readdirSync(root, { withFileTypes: true })
    .filter(d => d.isDirectory()).map(d => d.name).sort()
  assert.ok(installed.includes(role))
  assert.deepEqual(installed, readdirSync(root).filter(f => f.endsWith('.test.mjs'))
    .map(f => f.slice(0, -9)).sort())
  for (const key of installed) assert.ok(Object.hasOwn(prompts, key))
  for (const file of ['BOOTSTRAP.md', 'workspace/reference/workflow.md', 'workspace/examples/example.json']) {
    assert.equal(new Set(installed.map(r => readFileSync(join(root, r, file), 'utf8'))).size, installed.length)
  }
})

test('standalone agent: ' + role, t => {
  const tmp = mkdtempSync(join(tmpdir(), 'iron-bird-agent-'))
  t.after(() => rmSync(tmp, { recursive: true, force: true }))
  const dir = join(tmp, role)
  cpSync(join(root, role), dir, { recursive: true })
  const files = new Map()
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue
    assert.ok(entry.isFile(), 'No linked assets')
    const path = join(entry.parentPath, entry.name)
    files.set(path.slice(dir.length + 1).replaceAll('\\', '/'), readFileSync(path, 'utf8'))
  }
  const verify = () => check(files, role, prompts[role])
  verify()
  assert.equal(JSON.parse(files.get("workspace/examples/example.json")).packet, "Student requests elapsed-time correction on base 1, preserving the overnight label. No runner granted.")
  assert.ok(files.get("ACCEPTANCE.md").includes("Propose offset-aware subtraction. Preserve +1 local day. Mark checks blocked and request independent verification."))
  const manifest = files.get('CLAW.md')
  files.set('CLAW.md', manifest.replace('"read"', '"exec"'))
  assert.throws(verify, assert.AssertionError)
  files.set('CLAW.md', manifest)
  files.delete('workspace/reference/workflow.md')
  assert.throws(verify, assert.AssertionError)
})
