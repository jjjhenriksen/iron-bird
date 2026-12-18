import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./resources.mjs', import.meta.url))
for (const mode of ['clean', 'retain']) {
  test('synthetic flight teardown: ' + mode, () => {
    const run = spawnSync(process.execPath, ['--expose-gc', script, mode],
      { timeout: 60_000, killSignal: 'SIGKILL', encoding: 'utf8' })
    if (run.error) throw run.error
    const injected = mode === 'retain'
    assert.equal(run.status, injected ? 1 : 0, run.stderr + run.stdout)
    const result = JSON.parse(run.stdout)
    console.log(result)
    assert.equal(result.mode, mode)
    assert.equal(result.cycles, 100)
    assert.equal(result.regression, injected)
    assert.equal(result.peakGrowth.jobs, injected ? 100 : 0)
    assert.equal(result.firstExceeded.jobs, injected ? 1 : undefined)
  })
}
