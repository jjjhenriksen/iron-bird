import { mkdtempDisposableSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { flight, bench } from '../integration/scenarios.mjs'

const args = process.argv.slice(2)
const usage = 'Usage: node demo/run.mjs [--jsonl]'
if (args.length === 1 && ['--help', '-h'].includes(args[0])) {
  console.log(usage)
  console.log('Replay the synthetic flight and bore reviews. No live sessions.')
  console.log('Use --jsonl for one JSON packet per review, or node demo/challenge.mjs to participate.')
  process.exit(0)
}
if (args.length > 1 || (args.length && args[0] !== '--jsonl')) {
  console.error(usage)
  process.exit(1)
}

using dir = mkdtempDisposableSync(join(tmpdir(), 'iron-bird-'))
for (const scenario of [flight, bench]) {
  const packet = scenario(join(dir.path, scenario.name + '.sqlite'))
  if (args[0] === '--jsonl') {
    console.log(JSON.stringify(packet))
    continue
  }
  console.log(packet.scope, '—', packet.mode)
  for (const { type, payload, revision } of packet.history.exported) {
    const { text, record, outcome, injected } = payload
    console.log('r' + revision, type, injected ? '[injected]' : '', outcome ?? '', text,
      record?.cases ? 'duration: ' + record.status + '; local labels: ' + (record.cases.every(c => c.labelMatches) ? 'match' : 'mismatch') : record?.status ?? '', record?.interval?.join('–') ?? '', record?.unit ?? '', record?.needsObservation && record.status === 'blocked' ? record.reason : '')
  }
}
