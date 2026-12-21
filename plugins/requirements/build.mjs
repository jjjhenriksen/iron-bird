import { copyFileSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const output = process.argv[2]
if (!output) throw Error('Supply a new output directory')
mkdirSync(output)
mkdirSync(join(output, 'dist'))
mkdirSync(join(output, 'dist/core'))
for (const file of ['package.json', 'openclaw.plugin.json', 'README.md'])
  copyFileSync(new URL(file, import.meta.url), join(output, file))
copyFileSync(new URL('index.mjs', import.meta.url), join(output, 'dist/index.mjs'))
for (const file of ['index.mjs', 'interview-requirement.mjs', 'verification-matrix.mjs'])
  copyFileSync(new URL('../../packages/core/' + file, import.meta.url), join(output, 'dist/core', file))
copyFileSync(new URL('trace.mjs', import.meta.url), join(output, 'dist/trace.mjs'))

// Ship only browser modules in the native panel subtree. The form creates
// flat, JSON-only envelopes; it never imports the Node storage/runtime code.
const ui = join(output, 'dist/control-ui')
mkdirSync(join(ui, 'core'), { recursive: true })
for (const file of ['panel.js', 'trace.mjs', 'core/interview-requirement.mjs', 'core/verification-matrix.mjs'])
  copyFileSync(file === 'panel.js' ? new URL(file, import.meta.url) : join(output, 'dist', file), join(ui, file))
const core = readFileSync(join(output, 'dist/core/index.mjs'), 'utf8')
const start = core.indexOf('function requireThat(')
const end = core.indexOf('function timestamp(')
if (start < 0 || end <= start || !core.slice(start, end).includes('export function validateEnvelope'))
  throw Error('Review browser envelope adapter against Core')
writeFileSync(join(ui, 'core/index.mjs'), core.slice(start, end) + `
function isDeepStrictEqual(a, b) {
  if (Object.is(a, b)) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  return Array.isArray(a) === Array.isArray(b) && Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every(k => Object.hasOwn(b, k) && isDeepStrictEqual(a[k], b[k]))
}
`)

const asset = file => readFileSync(new URL('../../ui-kit/assets/' + file, import.meta.url))
const css = readFileSync(new URL('../../ui-kit/controls.css', import.meta.url), 'utf8')
  .replace(/url\(assets\/([\w.-]+)\)/g, (_, file) =>
    'url(data:font/' + file.split('.').pop() + ';base64,' + asset(file).toString('base64') + ')')
  .replaceAll('.ib-kit', '.ib-req').replaceAll('IBConcrete', 'IBReqConcrete').replaceAll('IBRedline', 'IBReqRedline')
writeFileSync(join(ui, 'panel.css'), css + `
.ib-req .ib-header { display:flex; align-items:center; gap:.5rem; flex-wrap:wrap }
.ib-req .ib-header::after { content:""; flex:0 0 4rem; height:4rem; margin-inline-start:auto; background:center/contain no-repeat url(data:image/webp;base64,${readFileSync(new URL('requirements.webp', import.meta.url)).toString('base64')}) }
.ib-req .ib-header h2 { flex:1 1 8rem; min-width:0 }
.ib-req .ib-header::before { content:""; flex:0 0 3rem; height:2rem; background:center/contain no-repeat url(data:image/svg+xml;base64,${asset('mark.svg').toString('base64')}) }
.ib-req .ib-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr)); gap:.75rem }
.ib-req input,.ib-req select { font:inherit; width:100%; min-width:0; padding:.45rem; color:#173640; background:white; border:2px solid #143640; min-height:44px }
.ib-req label { min-width:0 }
.ib-req [role=status] { border-inline-start:5px solid #751e2c; padding:.75rem; background:#fff; white-space:pre-line }
.ib-req h2 { margin:0; font:700 1.4rem IBReqConcrete,serif; color:#fff7df }
`)
copyFileSync(new URL('../../ui-kit/assets/OFL.txt', import.meta.url), join(output, 'OFL.txt'))
