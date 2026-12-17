import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { fixture } from './fixture.mjs'

// Never retain browser output, arguments, URLs or exception messages.
export function probe(binary, mismatch = false, launch = spawnSync) {
  const { data, sha256 } = fixture(42, 'bore/2')
  const trace = []
  const result = status => ({ status, sha256, trace })
  if (!binary) return result('blocked')
  const profile = mkdtempSync(join(tmpdir(), 'iron-bird-'))
  try {
    const html = `<!doctype html><meta http-equiv="Content-Security-Policy"
      content="default-src 'none'; script-src 'unsafe-inline'">
      <output></output><script>
      const rows = ${JSON.stringify(data.measurements)}
      document.querySelector('output').textContent = rows.length
      </script>`
    trace.push('launch')
    const run = launch(binary, ['--headless', '--no-first-run', '--disable-extensions',
      '--disable-background-networking', '--user-data-dir=' + profile, '--dump-dom',
      'data:text/html;charset=utf-8,' + encodeURIComponent(html)],
    { encoding: 'utf8', timeout: 20000, killSignal: 'SIGKILL' })
    if (['ENOENT', 'EACCES', 'ENOEXEC'].includes(run.error?.code)) return result('blocked')
    if (run.error || run.status !== 0) return result('failed')
    trace.push('dom')
    const count = run.stdout.match(/<output>([0-9]+)<\/output>/)?.[1]
    if (!count) return result('failed')
    trace.push('compare')
    return result(count === String(data.measurements.length + Number(mismatch)) ? 'passed' : 'failed')
  } finally {
    rmSync(profile, { recursive: true, force: true })
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const report = probe(process.argv[2], process.argv[3] === 'mismatch')
  console.log(JSON.stringify(report))
  process.exitCode = { passed: 0, failed: 1, blocked: 2 }[report.status]
}
