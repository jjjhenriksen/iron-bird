// Build into a new directory only. The runtime never needs the source tree.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const output = process.argv[2]
if (!output) throw new Error('Supply a new output directory')
mkdirSync(output)
mkdirSync(join(output, 'dist'))
for (const file of ['package.json', 'openclaw.plugin.json', 'README.md']) {
  copyFileSync(new URL(file, import.meta.url), join(output, file))
}
copyFileSync(new URL('index.mjs', import.meta.url), join(output, 'dist/index.mjs'))
copyFileSync(new URL('../../packages/proof/records.mjs', import.meta.url), join(output, 'dist/records.mjs'))

const ui = join(output, 'dist/control-ui')
mkdirSync(ui)
// Bundle only pure functions; neither the SDK nor node:crypto is browser code.
const records = readFileSync(join(output, 'dist/records.mjs'), 'utf8')
const entry = readFileSync(join(output, 'dist/index.mjs'), 'utf8')
function section(source, start, end) {
  const left = source.indexOf(start)
  const right = end ? source.indexOf(end, left) : source.length
  if (left < 0 || right <= left) throw Error('Missing preview boundary: ' + start)
  return source.slice(left, right)
}
writeFileSync(join(ui, 'panel.js'), [
  section(records, 'export function nonblank', 'export function result'),
  section(records, 'export function invalidate'),
  section(entry, 'const kinds', 'const object'),
  section(entry, 'function preview', 'const tool'),
  readFileSync(new URL('panel.js', import.meta.url), 'utf8')
].join('\n'))
const asset = file => readFileSync(new URL('../../ui-kit/assets/' + file, import.meta.url))
const css = readFileSync(new URL('../../ui-kit/controls.css', import.meta.url), 'utf8')
  .replace(/url\(assets\/([\w.-]+)\)/g, (_, file) =>
    'url(data:font/' + file.split('.').pop() + ';base64,' + asset(file).toString('base64') + ')')
  .replaceAll('.ib-kit', '.ib-impact').replaceAll('IBConcrete', 'IBImpactConcrete').replaceAll('IBRedline', 'IBImpactRedline')
writeFileSync(join(ui, 'panel.css'), css + `
.ib-impact .ib-header { display:flex; align-items:center; gap:.5rem; flex-wrap:wrap }
.ib-impact .ib-header::after { content:""; flex:0 0 4rem; height:4rem; margin-inline-start:auto; background:center/contain no-repeat url(data:image/webp;base64,${readFileSync(new URL('impact.webp', import.meta.url)).toString('base64')}) }
.ib-impact .ib-header h2 { flex:1 1 8rem; min-width:0 }
.ib-impact .ib-header::before { content:""; flex:0 0 3rem; height:2rem; background:center/contain no-repeat url(data:image/svg+xml;base64,${asset('mark.svg').toString('base64')}) }
.ib-impact input { display:block; width:100%; min-height:44px; font:inherit; margin-block:.75rem }
.ib-impact input::file-selector-button { min-height:44px; font:inherit; background:#ffcf66; color:#173640; border:2px solid #143640 }
.ib-impact dd { margin:0 0 .6rem; white-space:pre-wrap }
.ib-impact dt { font-weight:bold }
.ib-impact [role=status] { border-inline-start:5px solid #751e2c; padding:.75rem; background:#fff; white-space:pre-line }
.ib-impact h2 { margin:0; font:700 1.4rem IBImpactConcrete,serif; color:#fff7df }
`)
copyFileSync(new URL('../../ui-kit/assets/OFL.txt', import.meta.url), join(output, 'OFL.txt'))
