import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'

const args = process.argv.slice(2)
const usage = 'Usage: node demo/playback.mjs [--check]'
if (args.length === 1 && ['--help', '-h'].includes(args[0])) {
  console.log(usage)
  console.log('Compare the saved synthetic recording with the current CLI, then play it back.')
  console.log('Use --check to skip the pauses. A mismatch stops playback.')
  process.exit(0)
}
const check = args.length === 1 && args[0] === '--check'
if (args.length && !check) {
  console.error(usage)
  process.exit(1)
}

const recording = JSON.parse(readFileSync(new URL('./recording.json', import.meta.url)))
assert.equal(recording.schemaVersion, 1)
// Reproduce and review the capture before changing this pin. Playback needs no Git history.
assert.equal(recording.revision, '884f73ed4009006b4d352fc9ce44b0a565c0030d', 'Unexpected capture revision')
const output = execFileSync(process.execPath, [fileURLToPath(new URL('./run.mjs', import.meta.url))],
  { encoding: 'utf8' })
assert.equal(recording.stdout, output, 'Playback differs from the current CLI')
assert.equal(output.match(/synthetic fixture; no live sessions/g)?.length, 2)
assert.doesNotMatch(output, /\x1b|token|secret|password|bearer|private key|github_pat_|gh[pousr]_|\/Users\/|https?:\/\//i)
for (const line of recording.stdout.trimEnd().split('\n')) {
  console.log(line.trimEnd())
  if (!check) await wait(1300)
}
