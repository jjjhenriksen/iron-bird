// Run with Node 24: node packages/black-box/trade.mjs
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openBlackBox } from './index.mjs'

export function syntheticTrade() {
  return {
    schemaVersion: 1, projectId: 'stick-bridge', revision: 'A', id: 'truss-selection',
    type: 'decision', actor: 'designer', source: 'Synthetic CR-003 trade study',
    timestamp: '2026-12-16T12:00Z',
    payload: {
      text: 'Select a truss for further study',
      chosen: 'Warren', alternatives: ['Pratt', 'Warren'],
      assumptions: ['Same span and central load', 'Fully cured joints', 'Materials only'],
      forecasts: [
        { truss: 'Pratt', kind: 'forecast', massG: 470, loadKg: 25, costUSD: 14 },
        { truss: 'Warren', kind: 'forecast', massG: 410, loadKg: 22, costUSD: 12 },
      ],
      rationale: 'Both predict at least 20 kg capacity. Prefer lower mass and cost over extra capacity.',
    },
  }
}

// Completeness describes the comparison only, never physical verification.
export function replayTrade(box, projectId, decisionId) {
  const decision = box.replay(projectId).find(e => e.type === 'decision' && e.id === decisionId)
  if (!decision) throw new RangeError('Trade decision not found')
  const { alternatives, chosen, assumptions, forecasts } = decision.payload
  const names = new Set(alternatives.map(name => name.trim().toLowerCase()))
  if (alternatives.length !== 2 || names.size !== 2 || !alternatives.includes(chosen)
    || !Array.isArray(forecasts) || forecasts.length !== 2) {
    throw new TypeError('Expected two distinct trusses and a recorded choice')
  }
  if (!Array.isArray(assumptions) || !assumptions.length
    || !assumptions.every(a => typeof a === 'string' && a.trim())) {
    throw new TypeError('Missing trade assumptions')
  }
  for (const name of alternatives) {
    const row = forecasts.find(f => f?.truss === name)
    if (row?.kind !== 'forecast' || ![row.massG, row.loadKg, row.costUSD].every(
      value => Number.isFinite(value) && value >= 0)) {
      throw new TypeError('Expected mass, load and cost forecasts for each truss')
    }
  }
  return { decision, chosen, rejected: alternatives.find(name => name !== chosen) }
}

if (import.meta.main) {
  const dir = mkdtempSync(join(tmpdir(), 'bridge-trade-'))
  try {
    const path = join(dir, 'history.sqlite')
    const event = syntheticTrade()
    const writer = openBlackBox({ path })
    try { writer.append(event) } finally { writer.close() }
    const reader = openBlackBox({ path })
    try {
      console.log('Synthetic replay. Forecasts only; no measurements or physical tests.')
      console.log(JSON.stringify(replayTrade(reader, event.projectId, event.id), null, 2))
    } finally { reader.close() }
  } finally { rmSync(dir, { recursive: true }) }
}
