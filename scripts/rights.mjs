import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

function review(path) {
  if (path.startsWith('.github/')) return ['OpenClaw forms or style reference (CONTRIBUTING.md)', 'Match upstream revision and retain applicable MIT notices']
  if (path.startsWith('docs/brand-kit/assets/') && path.endsWith('.svg'))
    return ['docs/brand-kit/build-assets.mjs', 'Verify artwork inputs, generator and mark permissions']
  if (path.startsWith('demo/revision-navigation/') && path.endsWith('.png'))
    return ['Demo interface capture', 'Check capture provenance, embedded text, artwork and fonts']
  if (path.endsWith('.json')) return ['Repository data or manifest', 'Trace examples, source data, schemas and attribution terms']
  if (path.endsWith('.md')) return ['Repository text', 'Verify authors, adapted prompts, quotations and examples']
  if (/\.(mjs|css|html|smt2|lean|tla|cfg)$/.test(path))
    return ['Repository source', 'Verify contributors, borrowed code, bundled assets and notices']
  return ['Unclassified repository material', 'Identify origin and all applicable terms']
}

export function inventory(revision, files) {
  if (!files.length) throw Error('Empty inventory')
  const assets = files.map(({ path, blob }) => {
    const [source, obligation] = review(path)
    return { path, blob, source, obligation, rights: 'unresolved' }
  })
  // This audit has no clearance authority, even with complete coverage.
  return { revision, assets, redistribution: 'blocked' }
}

export function snapshot() {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', cwd: new URL('../', import.meta.url) })
  const revision = git('rev-parse', '--verify', 'HEAD').trim()
  const files = git('ls-tree', '-rz', revision).split('\0').filter(Boolean).map(row => {
    const match = /^100(?:644|755) blob ([a-f0-9]+)\t(.+)$/s.exec(row)
    if (!match) throw Error('Unsupported tree entry; manual review required')
    return { path: match[2], blob: match[1] }
  })
  return inventory(revision, files)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(snapshot(), null, 2))
  process.exitCode = 2
}
