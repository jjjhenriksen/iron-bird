import { execFileSync, spawnSync } from 'node:child_process'
import { relative } from 'node:path'
import { coverage } from './coverage.mjs'
import mapping from './trace-plan.json' with { type: 'json' }

const plan = mapping.flatMap(({ file, tests, ...fields }) =>
  tests.map(name => ({ ...fields, id: file + ':' + name })))
const byId = new Map(plan.map(row => [row.id, row]))

export function trace(revision, environment, observations) {
  const results = observations.map(({ file, name, nesting, status }) => {
    const row = byId.get(relative(process.cwd(), file) + ':' + name)
    if (!row || nesting !== 0) throw Error('Unmapped observation')
    return { ...row, revision, environment, status }
  })
  const report = coverage({ revision, environment, plan, results })
  for (const row of report.cases) {
    row.doubles = byId.get(row.id).doubles
    row.lastRunSHA = ['passed', 'failing'].includes(row.status) ? revision : null
  }
  report.uncovered = [...new Set(report.cases.filter(row => row.status !== 'passed')
    .map(row => row.requirement))]
  return report
}

function pin() {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
  if (git('status', '--porcelain')) throw Error('Dirty checkout')
  return git('rev-parse', 'HEAD')
}

if (import.meta.main) {
  try {
    const omit = process.argv[2] === '--omit-correction'
    if (process.argv.length !== (omit ? 3 : 2) || !process.version.startsWith('v24.'))
      throw Error('Expected Node 24 and valid arguments')
    const revision = pin()
    const run = spawnSync(process.execPath, ['--test', '--test-reporter=./scripts/trace-reporter.mjs',
      ...mapping.map(row => row.file)], { timeout: 60000, encoding: 'utf8' })
    if (run.error || ![0, 1].includes(run.status) || pin() !== revision)
      throw Error('Incomplete or changed run')
    const rows = run.stdout.trim().split('\n').filter(Boolean).map(line => JSON.parse(line))
    if (run.status && !rows.some(row => row.status === 'failing')) throw Error('Runner error')
    const observed = omit ? rows.filter(row => row.name !== 'synthetic directed correction survives SQLite reopen and Proof recheck') : rows
    const report = trace(revision, [process.version, process.platform, process.arch].join('-'), observed)
    console.log(JSON.stringify({ negativeControl: omit, ...report }, null, 2))
    if (report.uncovered.length || run.status || omit) process.exitCode = 1
  } catch {
    console.error('Blocked: check Node 24, clean revision, runner and exact test mapping')
    process.exitCode = 2
  }
}
