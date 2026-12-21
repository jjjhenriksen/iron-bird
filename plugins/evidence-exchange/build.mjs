import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const output = process.argv[2]
mkdirSync(output)
for (const file of ['index.mjs', 'README.md', 'package.json', 'openclaw.plugin.json'])
  copyFileSync(new URL(file, import.meta.url), join(output, file))
mkdirSync(join(output, 'dist'))
const ui = join(output, 'dist/control-ui')
mkdirSync(ui)
copyFileSync(new URL('panel.js', import.meta.url), join(ui, 'panel.js'))
const asset = file => readFileSync(new URL('../../ui-kit/assets/' + file, import.meta.url))
const css = readFileSync(new URL('../../ui-kit/controls.css', import.meta.url), 'utf8')
  .replace(/url\(assets\/([\w.-]+)\)/g, (_, file) =>
    'url(data:font/' + file.split('.').pop() + ';base64,' + asset(file).toString('base64') + ')')
  .replaceAll('.ib-kit', '.ib-exchange').replaceAll('IBConcrete', 'IBExchangeConcrete').replaceAll('IBRedline', 'IBExchangeRedline')
writeFileSync(join(ui, 'panel.css'), css + `
.ib-exchange .ib-header { display:flex; align-items:center; gap:.5rem; flex-wrap:wrap }
.ib-exchange .ib-header::after { content:""; flex:0 0 4rem; height:4rem; margin-inline-start:auto; background:center/contain no-repeat url(data:image/webp;base64,${readFileSync(new URL('exchange.webp', import.meta.url)).toString('base64')}) }
.ib-exchange .ib-header h2 { flex:1 1 8rem; min-width:0 }
.ib-exchange .ib-header::before { content:""; flex:0 0 3rem; height:2rem; background:center/contain no-repeat url(data:image/svg+xml;base64,${asset('mark.svg').toString('base64')}) }
.ib-exchange input { display:block; width:100%; min-height:44px; font:inherit; margin-block:.75rem }
.ib-exchange input::file-selector-button { min-height:44px; font:inherit; background:#ffcf66; color:#173640; border:2px solid #143640 }
.ib-exchange dd { margin:0 0 .6rem; white-space:pre-wrap }
.ib-exchange dt { font-weight:bold }
.ib-exchange [role=status] { border-inline-start:5px solid #751e2c; padding:.75rem; background:#fff; white-space:pre-line }
.ib-exchange h2 { margin:0; font:700 1.4rem IBExchangeConcrete,serif; color:#fff7df }
`)
copyFileSync(new URL('../../ui-kit/assets/OFL.txt', import.meta.url), join(output, 'OFL.txt'))

// Share the exact import/export checks; supply precomputed Web Crypto
// digests in place of Node's synchronous hash, scoped to one comparison.
const source = readFileSync(new URL('index.mjs', import.meta.url), 'utf8')
const begin = source.indexOf('const text = ')
const end = source.indexOf('export default {')
if (begin < 0 || end <= begin) throw Error('Check browser validation boundary')
const checks = source.slice(begin, end).replaceAll('export function ', 'function ')
writeFileSync(join(ui, 'validate.js'),
  'export function validate(input, hash) {\n' + checks + 'return importEvidence(input)\n}\n')
