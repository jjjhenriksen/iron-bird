import { mkdtempDisposableSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { flight, bench } from '../integration/scenarios.mjs'

using dir = mkdtempDisposableSync(join(tmpdir(), 'iron-bird-'))
for (const scenario of [flight, bench]) {
  const packet = scenario(join(dir.path, scenario.name + '.sqlite'))
  if (process.argv.includes('--jsonl')) {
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
