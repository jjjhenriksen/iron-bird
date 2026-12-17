import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'

const recording = JSON.parse(readFileSync(new URL('./recording.json', import.meta.url)))
assert.equal(recording.schemaVersion, 1)
// Reproduce and review the capture before changing this pin. Playback needs no Git history.
assert.equal(recording.revision, '907c1aeb94117e85e45e52c4ed5afb9232f7fa7c', 'Unexpected capture revision')
const output = execFileSync(process.execPath, [fileURLToPath(new URL('./run.mjs', import.meta.url))],
  { encoding: 'utf8' })
assert.equal(recording.stdout, output, 'Playback differs from the current CLI')
assert.equal(output.match(/synthetic fixture; no live sessions/g)?.length, 2)
assert.doesNotMatch(output, /\x1b|token|secret|password|bearer|private key|github_pat_|gh[pousr]_|\/Users\/|https?:\/\//i)
for (const line of recording.stdout.trimEnd().split('\n')) {
  console.log(line.trimEnd())
  if (!process.argv.includes('--check')) await wait(1300)
}
