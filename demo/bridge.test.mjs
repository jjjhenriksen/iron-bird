import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { replay, scenario } from './bridge.mjs'

test('CR-003: reopen SQLite and replay from a copy without Git or a Git executable', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'bridge-copy-'))
  try {
    for (const path of ['demo/bridge.mjs', 'integration/bridge-limits.mjs', 'packages',
      'templates/projects', 'skills/iron-bird-fmea', 'skills/bridge-test-card']) {
      cpSync(new URL('../' + path, import.meta.url), join(cwd, path), { recursive: true })
    }
    assert.equal(existsSync(join(cwd, '.git')), false)
    const text = execFileSync(process.execPath, ['demo/bridge.mjs'], {
      cwd, encoding: 'utf8', env: { PATH: cwd, TMPDIR: cwd }
    })
    assert.match(text, /stick-bridge\/A: Warren over Pratt.*lower mass and cost/)
    assert.match(text, /Dissent: Retain the fully cured assumption/)
    assert.match(text, /Student direction \(disputed\)/)
    assert.match(text, /synthetic-stick-bridge\/1 A, glue-1, cured: 417 g passed; materials cost unknown/)
    assert.match(text, /B, glue-2: reliance on A load stale; fixture calibration current/)
  } finally { rmSync(cwd, { recursive: true }) }
})

test('A remains accepted for load alone; B does not inherit the observation', () => {
  const { duties, project, risk, plan, result, replacement } = replay()
  assert.ok(project.defaults.methods.fmea && project.defaults.methods.reflection)
  assert.ok(duties.separated)
  assert.equal(plan.execution, 'not-run')
  assert.equal(plan.authorization, 'not-granted')
  assert.equal(risk.check.status, 'open')
  assert.equal(result.hold.load.status, 'accepted')
  assert.equal(result.capacity.observed.minimum, 20000)
  assert.equal(result.capacity.ultimate, 'unknown')
  assert.equal(result.cost.predicted, 1200)
  assert.equal(result.cost.observed.status, 'unknown')
  assert.equal(replacement.load.previousReason, result.hold.load.reason)
  assert.equal(replacement.load.status, 'stale')
  assert.equal(replacement.retained.status, 'current')
})

test('reject shifted brief, card, decision, direction and forecast pins', () => {
  for (const change of [
    d => d.brief.minimumMs++,
    d => d.card.contract.spanMm++,
    d => { d.trade.revision = 1 },
    d => { d.events[2].payload.record.trade.projectId = 'synthetic-stick-bridge' },
    d => { d.trade.timestamp = '2026-05-01T12:00Z' },
    d => d.trade.payload.forecasts[1].costUSD++
  ]) {
    const data = scenario()
    change(data)
    assert.throws(() => replay(data), assert.AssertionError)
  }
})

test('reject swapped specimen or a hold before the build', () => {
  const swapped = scenario()
  swapped.observation.payload.specimen = 'B'
  assert.throws(() => replay(swapped), /conflicts with build/)
  const early = scenario()
  early.first.timestamp = '2026-12-16T14:30:00Z'
  assert.throws(() => replay(early), assert.AssertionError)
})

test('erased dissent cannot yield a successful replay', () => {
  const data = scenario()
  data.events = data.events.filter(event => event.type !== 'dissent')
  assert.throws(() => replay(data), /dissent/)
})

test('unchanged dependency alone cannot establish calibration validity', () => {
  for (const expiry of ['2026-06-01T00:00:00Z', '2026-12-16T15:00:00Z', 'invalid']) {
    const data = scenario()
    data.calibration.validUntil = expiry
    assert.throws(() => replay(data), /Calibration must cover/)
  }
})
