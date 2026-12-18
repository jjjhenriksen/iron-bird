import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { writeFileSync, unlinkSync } from 'node:fs'
import { stageArchive } from './archive-staging.test-support.mjs'
import { join } from 'node:path'
import { loadTemplates } from './kit.mjs'
import manifest from './package.json' with { type:'json' }

test('offline archive installs only the intended kit and rejects drift', async t => {
  const { cwd, pack, install } = stageArchive(t, import.meta.dirname)
  assert.equal(manifest.private, true)
  assert.deepEqual(pack.files.map(f => f.path).sort(),
    ['README.md','package.json', ...manifest.files].sort())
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
  assert.deepEqual(Object.keys(kit).sort(), ['author','reviewer','verifier'])
  assert.match(kit.author, /A finding is not direction/)
  assert.match(kit.reviewer, /Never implement, merge/)
  assert.match(kit.verifier, /revision 1 trace cannot/)
  const target = join(dir, 'verifier.md')
  writeFileSync(target, kit.author)
  assert.throws(installed.loadTemplates, /Template mismatch/)
  unlinkSync(target)
  assert.throws(installed.loadTemplates, /ENOENT/)
})
