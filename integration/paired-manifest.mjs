import { createHash } from 'node:crypto'
import { isDeepStrictEqual as same } from 'node:util'
import { memoryProvider, openBlackBox } from '../packages/black-box/index.mjs'
import { validateReceipt } from '../packages/checkride/index.mjs'

const hash = text => createHash('sha256').update(text, 'utf8').digest('hex')
const label = x => typeof x === 'string' && x && x.trim() === x && x.isWellFormed() && !x.includes('\0')
const digest = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x)
function requireMatch(ok) {
  if (!ok) throw Error('Incomplete or inconsistent paired evidence')
}

function instant(value) {
  const ms = Date.parse(value)
  requireMatch(Number.isFinite(ms) && new Date(ms).toISOString() === value)
  return ms
}

// Version 1 uses compact JSON.stringify text, preserving key and event order.
// Reject ambiguous encodings (including duplicate keys) rather than re-signing them.
function parse(text) {
  requireMatch(typeof text === 'string' && text.isWellFormed())
  const value = JSON.parse(text)
  requireMatch(JSON.stringify(value) === text)
  return value
}

function checkArchive(archive, m) {
  requireMatch(hash(archive) === m.archiveSha256)
  const events = parse(archive)
  requireMatch(Array.isArray(events) && events.length === m.count && events.length > 0)
  const box = openBlackBox({ provider:memoryProvider() })
  try {
    // Validate ordinary Black Box event and citation links without writing to the source.
    requireMatch(box.importJSON(archive) === events.length)
  } finally { box.close() }
  for (const e of events) {
    if (e.type === 'finding' && e.payload.injected) {
      requireMatch(e.actor === 'fixture' && e.payload.sessionId === null)
    }
    requireMatch(e.projectId === m.projectId && e.revision === m.revision &&
      e.source === 'checkride:' + m.reviewId)
  }
  return events.filter(e => e.type === 'finding' && !e.payload.injected)
}

function checkCollection(m, findings) {
  const { tasks, seals, completions, probes, order, executionId, pin } = m
  for (const pair of [tasks, seals, completions]) requireMatch(Array.isArray(pair) && pair.length === 2)
  const ids = tasks.map(t => t.sessionId)
  const reviewers = tasks.map(t => t.reviewerId)
  for (const keys of [ids, reviewers]) requireMatch(keys.every(label) && new Set(keys).size === 2)
  const issued = instant(m.issuedAt)
  const revealed = instant(m.revealedAt)
  const prior = []
  for (const [i, task] of tasks.entries()) {
    const { reviewerId, sessionId } = task
    const { runId, receipt, findingIds, sealedAt, ...sealedTask } = seals[i]
    requireMatch(same(task, sealedTask) && task.schemaVersion === 1 && task.id === sessionId &&
      task.projectId === m.projectId && task.revision === m.revision &&
      task.scope === m.scope && task.checkrideId === m.reviewId)
    const sealed = instant(sealedAt)
    requireMatch(sealed <= revealed && (i === 0 || instant(seals[0].sealedAt) <= sealed))
    const checked = validateReceipt(receipt, task, pin, issued, sealed, prior)
    requireMatch(same(checked, receipt) && runId === checked.runHash)
    prior.push(seals[i])
    const own = findings.filter(e => e.actor === reviewerId)
    requireMatch(own.every(e => e.payload.sessionId === sessionId) &&
      same(findingIds, own.map(e => e.id)))
    const { runHash, sessionHash } = checked
    requireMatch(same(completions[i], { executionId, taskId:sessionId, runHash, sessionHash,
      status:'completed', findingIds }))
  }
  requireMatch(findings.every(e => reviewers.includes(e.actor)))
  // Positive controls bracket both denials. Task identities come from the pinned
  // roster, never from the presence (or absence) of a finding.
  requireMatch(instant(seals[0].receipt.deniedAt) <= instant(seals[1].receipt.deniedAt) &&
    instant(seals[1].receipt.deniedAt) <= instant(seals[0].sealedAt))
  const expected = [[0,0],[1,1],[0,1],[1,0],[0,0],[1,1]].map(([i,j]) => {
    const { runHash, sessionHash, denialHash, deniedAt } = seals[i].receipt
    return { actor:ids[i], target:ids[j], runHash, sessionHash,
      ...(i === j ? { status:'read' } : { status:'denied', denialHash, deniedAt }) }
  })
  requireMatch(same(probes, expected))
  requireMatch(same(order, [...ids.map(id => ['completed', id]),
    ...ids.map(id => ['sealed', id]), ['revealed']]))
}

// expectedSha256 MUST come from outside both artifacts. This checks synthetic
// consistency, not the authenticity of the producer, clock or access controls.
export function verifyPairedManifest(expectedSha256, manifest, archive) {
  requireMatch(digest(expectedSha256) && typeof manifest === 'string' && hash(manifest) === expectedSha256)
  const m = parse(manifest)
  requireMatch(m.version === 1 && m.mode === 'synthetic' && m.status === 'completed' &&
    [m.executionId, m.reviewId, m.projectId, m.scope].every(label) && digest(m.pin) &&
    ((Number.isSafeInteger(m.revision) && m.revision > 0) || label(m.revision)))
  checkCollection(m, checkArchive(archive, m))
  return { status:'matched', mode:'synthetic', authenticated:false, events:m.count }
}
