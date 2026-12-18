import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export function stageArchive(t, sourceDir) {
  const cwd = mkdtempSync(join(tmpdir(), 'ib-kit-'))
  t.after(() => rmSync(cwd, { recursive:true, force:true }))
  const npm = (dir, ...args) => execFileSync('npm', [...args, '--offline', '--ignore-scripts',
    '--no-audit', '--no-fund'], { cwd:dir, encoding:'utf8' })
  const [pack] = JSON.parse(npm(sourceDir, 'pack', '--json', '--pack-destination', cwd))
  return { cwd, pack, install() {
    writeFileSync(join(cwd, 'package.json'), '{"private":true}')
    npm(cwd, 'install', './' + pack.filename)
  } }
}
