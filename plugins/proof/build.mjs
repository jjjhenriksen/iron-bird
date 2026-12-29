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
for (const file of ['inspection.mjs', 'records.mjs']) {
  copyFileSync(new URL('../../packages/proof/' + file, import.meta.url), join(output, 'dist', file))
}

const ui = join(output, 'dist/control-ui')
mkdirSync(ui)
copyFileSync(new URL('panel.js', import.meta.url), join(ui, 'panel.js'))

// Reuse Proof's exact interval checks. Only the browser copy swaps Node's
// UUID source and deep comparison (plain fixture records and arrays only).
const inspection = readFileSync(join(output, 'dist/inspection.mjs'), 'utf8')
  .replace("'./records.mjs'", "'./records.js'")
  .replace("import { isDeepStrictEqual } from 'node:util'", `function isDeepStrictEqual(a, b) {
  if (Object.is(a, b)) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  return Array.isArray(a) === Array.isArray(b) && Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every(k => Object.hasOwn(b, k) && isDeepStrictEqual(a[k], b[k]))
}`)
const records = readFileSync(join(output, 'dist/records.mjs'), 'utf8')
  .replace("import { randomUUID } from 'node:crypto'", 'const randomUUID = () => crypto.randomUUID()')
if (/node:|\.mjs/.test(inspection + records)) throw Error('Review Proof browser imports')
writeFileSync(join(ui, 'inspection.js'), inspection)
writeFileSync(join(ui, 'records.js'), records)

const asset = file => readFileSync(new URL('../../ui-kit/assets/' + file, import.meta.url))
const css = readFileSync(new URL('../../ui-kit/controls.css', import.meta.url), 'utf8')
  .replace(/url\(assets\/([\w.-]+)\)/g, (_, file) =>
    'url(data:font/' + file.split('.').pop() + ';base64,' + asset(file).toString('base64') + ')')
  .replaceAll('.ib-kit', '.ib-proof').replaceAll('IBConcrete', 'IBProofConcrete').replaceAll('IBRedline', 'IBProofRedline')
writeFileSync(join(ui, 'panel.css'), css + `
.ib-proof { min-width:0; max-height:100%; overflow:auto; color-scheme:light }
.ib-proof .ib-header { display:flex; align-items:center; gap:.5rem; flex-wrap:wrap }
.ib-proof .ib-header::before { content:""; flex:0 0 3rem; height:2rem; background:center/contain no-repeat url(data:image/svg+xml;base64,${asset('mark.svg').toString('base64')}) }
.ib-proof .ib-header::after { content:""; flex:0 0 4rem; height:4rem; margin-inline-start:auto; background:center/contain no-repeat url(data:image/webp;base64,${readFileSync(new URL('proof.webp', import.meta.url)).toString('base64')}) }
.ib-proof h2 { flex:1 1 6rem; min-width:0; margin:0; font:700 1.4rem/1.1 IBProofConcrete,serif; color:#fff7df }
.ib-proof h3 { margin:.8rem 0 0; font:700 1.3rem/1.2 IBProofConcrete,serif; color:#173640 }
.ib-proof p { margin:.4rem 0; text-wrap:pretty }
.ib-proof .ib-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr)); gap:1rem; align-items:end; margin-top:1rem }
.ib-proof label { font-size:1rem }
.ib-proof button + button { background:transparent }
.ib-proof input { display:block; width:100%; min-width:0; min-height:44px; font:inherit; color:#173640; background:white; padding:.35rem; border:2px solid #143640 }
.ib-proof [role=status] { border-inline-start:5px solid #751e2c; padding:.75rem; background:white }
.ib-proof [role=status] strong { font-size:1.3rem }
.ib-proof .ib-scale { position:relative; height:2rem; background:#f0f0eb; margin-block:.5rem; direction:ltr }
.ib-proof .ib-scale span { position:absolute; height:100%; background:#d2e4dc; border-inline:2px dashed #143640 }
.ib-proof .ib-scale i { position:absolute; top:30%; height:40%; min-width:2px; background:#751e2c }
.ib-proof .ib-note { font-size:1.7rem; word-spacing:.16em; letter-spacing:.035em; line-height:1.35 }
`)
copyFileSync(new URL('../../ui-kit/assets/OFL.txt', import.meta.url), join(output, 'OFL.txt'))
