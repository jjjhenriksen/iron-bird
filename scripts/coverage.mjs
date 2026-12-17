import { readFileSync } from 'node:fs'

const label = value => typeof value === 'string' && value.trim().length > 0
const modes = ['simulated', 'replay', 'live']
const levels = ['local', 'integration', 'live']
const outcomes = ['passed', 'failing', 'skipped', 'blocked']

// One plan and one batch of normalized observations. No host trust on this path.
export function coverage({ revision, environment, plan, results = [] }) {
  if (!label(revision) || !/^[a-f0-9]{40}$/.test(revision) || !label(environment) ||
      !Array.isArray(plan) || !plan.length || !Array.isArray(results)) {
    throw Error('Blocked: expected revision, environment, plan and result list')
  }
  const cases = new Map()
  const groups = new Map()
  for (const { id, requirement, level, mode } of plan) {
    if (!label(id) || cases.has(id) || !label(requirement) ||
        !levels.includes(level) || !modes.includes(mode)) throw Error('Invalid coverage plan')
    const key = JSON.stringify([requirement, level, mode])
    if (!groups.has(key)) groups.set(key, {
      requirement, level, mode, executed: 0, passed: 0, failing: 0, skipped: 0, blocked: 0
    })
    cases.set(id, { id, requirement, level, mode, status: 'blocked', reason: 'missing result' })
  }

  const seen = new Set()
  for (const result of results) {
    const row = cases.get(result.id)
    if (!row || seen.has(row.id)) throw Error('Unknown or duplicate result')
    seen.add(row.id)
    if (row.level === 'live' || row.mode === 'live') {
      row.reason = 'no trusted live evidence'
    } else if (result.revision !== revision || result.environment !== environment ||
               result.requirement !== row.requirement ||
               result.mode !== row.mode || result.level !== row.level) {
      row.reason = 'missing or mismatched run context'
    } else if (!outcomes.includes(result.status) || result.status === 'blocked') {
      row.reason = 'blocked or invalid outcome'
    } else {
      row.status = result.status
      delete row.reason
    }
  }

  for (const row of cases.values()) {
    const group = groups.get(JSON.stringify([row.requirement, row.level, row.mode]))
    group[row.status]++
    if (row.status === 'passed' || row.status === 'failing') group.executed++
  }
  return { revision, environment, groups: [...groups.values()], cases: [...cases.values()] }
}

if (import.meta.main) {
  try {
    const report = coverage(JSON.parse(readFileSync(0, 'utf8')))
    console.log(JSON.stringify(report, null, 2))
    if (report.groups.some(g => g.blocked || g.failing || g.skipped)) process.exitCode = 1
  } catch {
    console.error('Blocked: invalid coverage input')
    process.exitCode = 2
  }
}
