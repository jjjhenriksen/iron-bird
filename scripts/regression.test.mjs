import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('a failed profile survives later successes; missing npm blocks the run', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'ib-pipeline-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  mkdirSync(join(cwd, 'scripts'))
  const cli = join(cwd, 'scripts/regression.mjs')
  copyFileSync(new URL('./regression.mjs', import.meta.url), cli)
  writeFileSync(join(cwd, 'scripts/profile.mjs'),
    'if (process.argv[2] === "local") process.exitCode = 7')
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({
    private: true, scripts: { check: 'node -e "process.exit(0)"' }
  }))
  function run(PATH) {
    const child = spawnSync(process.execPath, [cli], {
      cwd, env: { PATH, HOME: cwd, npm_config_offline: 'true' },
      encoding: 'utf8', timeout: 20000
    })
    assert.ifError(child.error)
    assert.equal(child.status, 1, child.stderr)
    return child.stdout.split('\n').filter(line => line.startsWith('regression '))
  }
  const profiles = ['regression local: failed', 'regression integration: passed']
  assert.deepEqual(run(process.env.PATH), [...profiles, 'regression check: passed'])
  writeFileSync(join(cwd, 'scripts/profile.mjs'), 'process.exitCode = 0')
  assert.deepEqual(run(cwd), [
    'regression local: passed', 'regression integration: passed', 'regression check: blocked'
  ])
})
