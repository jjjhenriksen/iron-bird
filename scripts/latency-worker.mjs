import { mkdtempDisposableSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout } from 'node:timers/promises'
import { flight } from '../integration/scenarios.mjs'

function review() {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'flight-latency-'))
  return flight(join(dir.path, 'review.sqlite'))
}

{ using probe = mkdtempDisposableSync(join(tmpdir(), "latency-preflight-")) }

process.on('message', async ({ id, delay }) => {
  let packet
  try {
    packet = review()
  } catch {
    packet = null
  }
  if (delay) await setTimeout(150)
  process.send({ id, packet })
})
