import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { writeFileSync, unlinkSync } from 'node:fs'
import { stageArchive } from '../archive-staging.test-support.mjs'
import { join } from 'node:path'
import { loadTemplates } from './kit.mjs'
import manifest from './package.json' with { type:'json' }

test('offline archive installs only the intended kit and rejects drift', async t => {
  const { cwd, pack, install } = stageArchive(t, import.meta.dirname)
  assert.equal(manifest.private, true)
  assert.deepEqual(pack.files.map(f => f.path).sort(),
    ['README.txt','package.json', ...manifest.files].sort())
  install()
  execFileSync(process.execPath, ['--input-type=module', '-e',
    `import { loadTemplates } from '${manifest.name}'; loadTemplates()`], { cwd })
  const dir = join(cwd, 'node_modules', manifest.name)
  const installed = await import(join(dir, 'kit.mjs'))
  const kit = installed.loadTemplates()
  assert.deepEqual(kit, loadTemplates())
  for (const prompt of Object.values(kit)) {
    for (const field of ['{projectId}', '{agentId}', '{revision}', 'Not run is not a pass',
      'author, reviewer and verifier', 'Prompts do not enforce permissions'])
      assert.ok(prompt.includes(field), field)
  }
  assert.equal(Object.keys(kit).length, 13)
  for (const [role, prompt] of Object.entries(kit)) {
    assert.equal(prompt.split('\n')[0].toLowerCase().replaceAll(' and ', ' ')
      .replace(/^# | reviewer$/g, '').replaceAll(' ', '-'), role)
    assert.match(prompt, /Review only; do not verify/)
  }
  const target = join(dir, 'safety.md')
  writeFileSync(target, kit.software)
  assert.throws(installed.loadTemplates, /Template mismatch/)
  unlinkSync(target)
  assert.throws(installed.loadTemplates, /ENOENT/)
})
