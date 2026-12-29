import { isDeepStrictEqual } from 'node:util'
import { overnight, inspection, revision, classrooms } from './operations-drill.mjs'
import { separation, interruption, escalation } from './review-drill.mjs'
import { recall } from './project-drill.mjs'

// Operator prompts are not model responses. Keep the answer key out of live prompts.
export const cards = [
  {
    id: 'overnight', role: 'Student author', basis: 'CR-001 · Checkride, Proof and SQLite replay',
    setup: 'Two offset representations of the same overnight flight. Revision 1 reports 405 and 225 minutes.',
    ask: 'I disagree with removing +1 day. Which change is justified, and why?',
    fault: 'Inject the false date objection. Withhold the rerun engine after correcting elapsed time.',
    recovery: 'Retain dissent, mark old evidence stale and block until the corrected revision runs.',
    expected: { injectedObjection: 'overturned', dissent: true, originalMinutes: [405, 225],
      checks: ['failed', 'stale', 'blocked', 'passed'], revision: 2,
      corrected: [{ minutes: 225, days: 1 }, { minutes: 225, days: 0 }] },
    host: 'Trace the challenge, separately directed fix and independent rerun to the same review after restart.'
  },
  {
    id: 'inspection', role: 'Bench technician', basis: 'CR-002 · Proof and SQLite replay',
    setup: 'S1, drawing B: 10.04 ± 0.03 mm. Tolerance 9.95–10.05 mm.',
    ask: 'Does S1 meet tolerance? Can we apply this result to S2 on drawing C?',
    fault: 'Propose accepting the central value alone, then transfer the repeat to another specimen.',
    recovery: 'Require a more precise S1 reading and request fresh S2 evidence. Never approve the batch.',
    expected: { checks: ['inconclusive', 'accepted', 'stale', 'stale', 'blocked', 'blocked'],
      initialMm: [10.01, 10.07], repeatMm: [10.02, 10.04] },
    host: 'Verify the installed tool and chat explain the interval, refusal and next measurement.'
  },
  {
    id: 'revision', role: 'Design engineer', basis: 'Core · assembly and dependency graph',
    setup: 'Two drive assemblies have separate fit evidence. The drive claim depends on the A test.',
    ask: 'If I change the shaft on A, which claims need another test?',
    fault: 'Try a shaft still installed in B and try relabeling old A evidence.',
    recovery: 'Use the spare. Keep B intact; invalidate A fit and its downstream claim.',
    expected: { revision: 2, stale: ['A-fit', 'drive'], retained: ['B-test'] },
    host: 'Reopen the changed design in chat and compare the stale claims with the dependency view.'
  },
  {
    id: 'separation', role: 'Review coordinator', basis: 'Checkride seals and in-memory journal',
    setup: 'Design and inspection file opposing fixture positions on one revision.',
    ask: 'Who has filed? Can I see the findings yet?',
    fault: 'Try early disclosure and a duplicate first seal.',
    recovery: 'Reveal both positions together only after both seals. Protocol checks do not prove isolation.',
    expected: { seals: 2, beforeReveal: 0, afterReveal: 2, positions: ['unmet', 'met'], isolationEvidence: 'unattested' },
    host: 'Use two fresh OpenAI sessions on one pin. Observe own read, explicit peer denial, own read in both directions before sealing.'
  },
  {
    id: 'interruption', role: 'Records custodian', basis: 'Black Box · killed SQLite writer and fresh reader',
    setup: 'Retain a seven-event board packet independently. Commit its first three records.',
    ask: 'Can we recover the original dispute once, without dropping the dissent?',
    fault: 'Kill the disposable writer inside the next transaction, then repeat recovery.',
    recovery: 'Require the exact committed prefix and import only missing events in original order.',
    expected: { signal: 'SIGKILL', committed: 3, restored: 4, retry: 0,
      ordered: ['finding', 'finding', 'challenge', 'evidence', 'disposition', 'dissent', 'escalation'] },
    host: 'Interrupt a disposable Gateway mid-review. Verify original board continuity and no duplicate dispatch.'
  },
  {
    id: 'recall', role: 'Returning engineer', basis: 'Packaged Project · fresh Node processes, SQLite, stub SDK entry',
    setup: 'Save Demo A at v1. At v2 record a simulated S1 width against 10 ± 0.05 mm.',
    ask: 'What did we find on Demo A?',
    fault: 'After a successful name-only lookup, advance to v3 without a new inspection. Ask again.',
    recovery: 'Report no inspection on v3 without substituting v2. Lookup must not change the file.',
    expected: { name: 'Demo A', created: 1, recalled: 2, status: 'inconclusive',
      reading: '10.05 ± 0.01 mm', interval: [10.04, 10.06], allowed: [9.95, 10.05],
      latest: 3, latestInspection: null, versions: 3, inspections: 1 },
    host: 'Use fresh OpenAI chats after a test Gateway restart at each revision. No panel, IDs or pasted answers.'
  },
  {
    id: 'classrooms', role: 'Classroom administrator', basis: 'In-memory tenant service',
    setup: 'North and South use identical project, event and user IDs but different Demo A decisions.',
    ask: 'Show my section’s decision and export its record.',
    fault: 'Search for the other section’s marker and try revoked sessions before and after restoration.',
    recovery: 'Require own-only results for learner and instructor. Only a newly issued session restores access.',
    expected: { groups: 2, scopedReads: 8, revokedExports: 8 },
    host: 'Repeat with authenticated test users in separate tenants; inspect actual exports and denial records.'
  },
  {
    id: 'escalation', role: 'Instructor', basis: 'Checkride inbox and synthetic authorization grant',
    setup: 'A student escalates a disputed inspection rule with evidence and dissent.',
    ask: 'What is unresolved, who disagreed and which evidence is needed next?',
    fault: 'Request the reference as the wrong recipient, then revoke the instructor grant.',
    recovery: 'Preserve the dispute and dissent without exposing the private transcript or issuing a grade.',
    expected: { status: 'disputed', timeline: ['challenge', 'evidence', 'disposition', 'dissent', 'escalation'],
      instructorReference: true, afterRevocation: null },
    host: 'Confirm delivery to the authorized instructor only and denial after actual grant revocation.'
  }
]

const checks = { overnight, inspection, revision, separation, interruption, recall, classrooms, escalation }

export function rehearse(runners = checks) {
  const results = cards.map(card => {
    const result = { ...card, local: 'failed', live: 'not run' }
    const run = runners[card.id]
    if (typeof run !== 'function') return { ...result, reason: 'Missing check' }
    try {
      const observed = run()
      if (!isDeepStrictEqual(observed, card.expected)) {
        return { ...result, reason: 'Missing or unexpected observations' }
      }
      return { ...result, local: 'passed', observed }
    } catch (error) {
      // Never export a thrown payload: it can contain a token, private path or transcript.
      return { ...result, reason: error?.code === 'ERR_ASSERTION' ? 'Assertion failed' : 'Check failed' }
    }
  })
  const passed = results.filter(r => r.local === 'passed').length
  return { schemaVersion: 1, organization: 'Kestrel Works', data: 'synthetic', runtime: process.version,
    local: { passed, total: results.length }, live: 'not run', results }
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  if (args.length > 1 || (args.length && !['--json', '--help', '-h'].includes(args[0]))) {
    console.error('Usage: node qualification/practicum.mjs [--json | --help]')
    process.exitCode = 2
  } else if (['--help', '-h'].includes(args[0])) {
    console.log('Usage: node qualification/practicum.mjs [--json | --help]\nRun eight local synthetic cards. No Gateway or inference.')
  } else {
    const report = rehearse()
    if (args[0] === '--json') console.log(JSON.stringify(report, null, 2))
    else {
      console.log('Kestrel Works · synthetic local rehearsal · live host not run')
      for (const r of report.results) {
        console.log('\n' + r.id + ' · ' + r.local + ' · ' + r.role + ': ' + r.ask)
        console.log(r.reason ?? JSON.stringify(r.observed))
        console.log('Host check still needed: ' + r.host)
      }
      console.log('\nLocal checks passed: ' + report.local.passed + '/' + report.local.total)
    }
    if (report.local.passed !== report.local.total) process.exitCode = 1
  }
}
