// node --test integration/composition.test.mjs
// Local synthetic SDK fixture only. No agent execution or host installation.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir, release } from 'node:os'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const sources = {
  plugin:['plugins/black-box','iron-bird-black-box'],
  skill:['skills/iron-bird-uncertainty','@iron-bird/uncertainty'],
  template:['templates','@iron-bird/general-agents']
}
const all = Object.keys(sources)
for (const selected of [['plugin'], ['skill'], ['template'], all]) {
  test('private profile: ' + selected.join('+'), t => {
    const base = mkdtempSync(join(tmpdir(), 'ib-matrix-'))
    t.after(() => rmSync(base, { recursive:true, force:true }))
    const cwd = join(base, 'profile')
    mkdirSync(cwd)
    const omitted = all.filter(k => !selected.includes(k))
    const packages = []
    for (const kind of selected) {
      const [path, name] = sources[kind]
      let source = join(root, path)
      if (kind === 'plugin') {
        const stage = join(base, 'stage')
        execFileSync(process.execPath, [join(source, 'build.mjs'), stage])
        source = stage
      }
      const [pkg] = JSON.parse(execFileSync('npm', ['pack','--offline','--ignore-scripts',
        '--json','--pack-destination',base], { cwd:source }))
      assert.equal(pkg.name, name)
      assert.equal(pkg.version, '0.1.0')
      assert.match(pkg.integrity, /^sha512-/)
      packages.push([name, pkg.version, pkg.integrity])
      const dir = join(cwd, kind)
      mkdirSync(dir)
      execFileSync('tar', ['-xzf',join(base,pkg.filename),'--strip-components=1','-C',dir])
    }
    assert.deepEqual(readdirSync(cwd).sort(), [...selected].sort())
    if (selected.includes('plugin')) {
      const sdk = join(cwd, 'node_modules/openclaw')
      mkdirSync(sdk, { recursive:true })
      writeFileSync(join(sdk,'package.json'), JSON.stringify({
        exports:{ './plugin-sdk/plugin-entry':'./entry.mjs' }
      }))
      writeFileSync(join(sdk,'entry.mjs'), 'export const definePluginEntry = entry => entry')
    }
    t.diagnostic(JSON.stringify({ node:process.version, os:process.platform, release:release(),
      arch:process.arch, packages, omitted, host:'simulated', live:'not run' }))
    const code = 'await (' + exercise.toString() + ')(' + JSON.stringify(selected) + ')'
    execFileSync(process.execPath, ['--input-type=module','-e',code], { cwd, env:{ HOME:cwd } })
  })
}

// Runs in the disposable profile with no imports from the checkout.
async function exercise(selected) {
  const { default:assert } = await import('node:assert/strict')
  const { execFileSync } = await import('node:child_process')
  let observation
  if (selected.includes('skill')) {
    const run = u => execFileSync(process.execPath, ['skill/run.mjs','10040',u], { stdio:'pipe' })
    observation = JSON.parse(run('30'))
    assert.equal(observation.result, 'inconclusive')
    assert.deepEqual(observation.interval, [10010,10070])
    assert.throws(() => run('-1'), /Invalid uncertainty/)
  }
  let brief
  if (selected.includes('template')) {
    const { loadTemplates } = await import('./template/kit.mjs')
    const roles = loadTemplates()
    assert.deepEqual(Object.keys(roles).sort(), ['author','reviewer','verifier'])
    brief = roles.reviewer.replace('{scope}', observation?.specimen ?? 'fixture')
    assert.match(brief, /read-only/)
    if (observation) assert.match(brief, /reviewing S1/)
  }
  if (selected.includes('plugin')) {
    const { default:entry } = await import('./plugin/index.mjs')
    const tools = []
    entry.register({ registerTool:tool => tools.push(tool) })
    assert.deepEqual(tools.map(t => t.name), ['iron_bird_history_replay'])
    const projectId = observation?.projectId ?? 'fixture'
    const events = [{ schemaVersion:1, projectId, id:'review', revision:1, actor:'fixture',
      timestamp:'2026-12-16T12:00Z', source:'synthetic', type:'finding',
      payload:{ injected:false, text:JSON.stringify({ brief, observation, task:'Review limits' }) } }]
    const expected = structuredClone(events)
    const run = rows => tools[0].execute('fixture', { projectId, events:rows })
    assert.deepEqual((await run(events)).details, { projectId, events:expected, archived:false })
    await assert.rejects(run([...events,...events]))
  }
}
