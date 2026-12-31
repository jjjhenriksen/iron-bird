import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { admit, requireThat as check, nonblank } from './policy.mjs'
export { triggers, allowed } from './policy.mjs'

const resolved = ['overturned', 'upheld']
const outcomes = [...resolved, 'inconclusive', 'unknown', 'stale', 'blocked', 'disputed', 'conditionally accepted']

function digest(value) {
  check(typeof value === 'string' && /^[a-f0-9]{64}$/.test(value), 'expected SHA-256 hex')
  return value
}

// Audit references come from the trusted host, never from a reviewer.
export function validateReceipt(input, task, pin, issuedAt, sealedAt, seals) {
  const { taskId, reviewerId, revision, fresh, isolated, readOnly, peerAccess,
    runHash, sessionHash, denialHash, deniedAt, pin:observed } = input ?? {}
  check(taskId === task.sessionId && reviewerId === task.reviewerId &&
    revision === task.revision && observed === pin, 'receipt does not match pinned task')
  check(fresh === true && isolated === true && readOnly === true && peerAccess === 'denied',
    'missing isolation evidence')
  const time = typeof deniedAt === 'string' ? Date.parse(deniedAt) : NaN
  check(time >= issuedAt && time <= sealedAt && new Date(time).toISOString() === deniedAt,
    'denial outside collection window')
  const refs = { runHash, sessionHash, denialHash }
  for (const [key, value] of Object.entries(refs)) {
    digest(value)
    for (const seal of seals.values()) check(seal.receipt[key] !== value, 'reused ' + key)
  }
  return { taskId, reviewerId, revision, pin, fresh, isolated, readOnly, peerAccess, ...refs, deniedAt }
}

// Scope the synchronous seal calls by native session ID, not wrapper identity.
// No attempt state survives the call or travels in an exported receipt.
const activePairs = new Map()
export function sealPair(board, pending, { exactReplies = false } = {}) {
  const ids = pending.map(entry => entry.sessionId)
  check(ids.length === 2 && ids[0] !== ids[1] && !ids.some(id => activePairs.has(id)),
    'expected two available sessions')
  const attempt = exactReplies ? {
    staged:new Map(), expected:new Map(pending.map(({ sessionId, rows }) => {
      check(rows.length === 1, 'expected one terminal reply')
      return [sessionId, Buffer.from(nonblank(rows[0].text), 'utf8')]
    }))
  } : {}
  for (const id of ids) activePairs.set(id, attempt)
  try {
    for (const { sessionId, rows, receipt } of pending) board.seal(sessionId, rows, receipt)
    if (exactReplies) {
      check(typeof attempt.commit === 'function', 'board did not verify paired intake')
      attempt.commit()
    }
  } finally {
    for (const id of ids) activePairs.delete(id)
    attempt.abortPartial?.()
  }
}

// Only the trusted coordinator receives this object. Reviewers receive one task each.
export function createCheckride({ schemaVersion, id, projectId, revision, scope, reviewers, injected = [] }, policy, journal = null, original) {
  // Trusted synchronous Black Box only. An uncertain commit needs reconciliation.
  function persist(rows) {
    if (journal === null) return
    const prior = phase
    phase = 'writing'
    try {
      check(journal.importJSON(JSON.stringify(rows)) === rows.length, 'journal write incomplete')
    } catch (error) {
      phase = 'aborted'
      throw error
    }
    phase = prior
  }
  const roster = admit(reviewers, policy)
  check(schemaVersion === 1, 'expected schemaVersion 1')
  if (!Number.isSafeInteger(revision) || revision <= 0) nonblank(revision)
  const base = { schemaVersion, projectId: nonblank(projectId), revision }
  const packet = { ...base, id: nonblank(id), scope: nonblank(scope) }
  const pin = 'pin' in policy ? digest(policy.pin) : null
  let references
  if (original !== undefined) {
    check(pin && original?.projectId === projectId && original.revision === revision &&
      original.checkrideId === id, 'original scope mismatch')
    const { observationId, proofResultId } = original
    check([observationId, proofResultId].every(value => typeof value === 'string' &&
      value.trim() === value && value && value.isWellFormed() && !value.includes(String.fromCharCode(0))),
      'invalid original references')
    references = { observationId, proofResultId }
  }
  const issuedAt = Date.now()
  packet.isolationEvidence = pin ? 'host-receipts' : 'unattested'
  const sessions = [...roster].map(reviewerId => {
    const sessionId = randomUUID()
    return { ...base, id: sessionId, sessionId, reviewerId, checkrideId: id, scope }
  })
  const seals = new Map()
  const events = []
  const findings = new Map()
  let phase = 'sealed collection'
  const expect = stage => check(phase === stage, 'expected ' + stage)
  function event(type, actor, payload, key = randomUUID()) {
    return { ...base, id:key, type, actor:nonblank(actor), source:'checkride:' + id,
      timestamp:new Date().toISOString(), payload }
  }
  function collect(rows, actor, sessionId, destination = findings) {
    check(Array.isArray(rows), 'expected findings')
    const pending = Array.from(rows, ({ id, text, triage }) => {
      const payload = { text:nonblank(text), injected:!sessionId, sessionId }
      if (sessionId && references) Object.assign(payload, references)
      if (sessionId && triage !== undefined) {
        const { requirement, position } = triage ?? {}
        check(typeof requirement === 'string' && requirement && requirement.trim() === requirement &&
          ['met', 'unmet', 'uncertain'].includes(position), 'invalid triage labels')
        payload.triage = { requirement, position }
      }
      return event('finding', actor, payload, nonblank(id))
    })
    const keys = new Set(destination.keys())
    for (const row of pending) {
      check(!keys.has(row.id), 'duplicate finding')
      keys.add(row.id)
    }
    for (const row of pending) destination.set(row.id, row)
    return pending.map(row => row.id)
  }
  collect(injected, 'fixture', null)

  function linked(type, findingId, actor, text, extra = {}) {
    check(findings.has(findingId), 'unknown finding')
    const row = event(type, actor, { findingId, text:nonblank(text), ...extra })
    persist([row])
    events.push(row)
    return row.id
  }
  const history = key => events.filter(e => e.payload.findingId === key)
  const result = key => history(key).findLast(e => e.type === 'disposition')
  function status(key) {
    return result(key)?.payload.outcome ??
      (history(key).some(e => e.type === 'challenge') ? 'disputed' : 'unknown')
  }

  function conclusion(findingId) {
    const summary = { findingId, status:status(findingId) }
    const decision = result(findingId)?.payload
    if (decision && !resolved.includes(decision.outcome)) {
      summary.reason = decision.text
      summary.nextEvidence = decision.nextEvidence
      if (decision.conditions) summary.conditions = decision.conditions
    }
    return summary
  }

  return Object.freeze({
    get sessions() { return structuredClone(sessions) },
    seal(sessionId, rows, reference = null) {
      expect('sealed collection')
      const task = sessions.find(s => s.sessionId === sessionId)
      check(task && !seals.has(sessionId), 'unknown or already sealed session')
      const attempt = activePairs.get(sessionId)
      if (attempt) {
        check(sessions.length === 2 && sessions.every(s => activePairs.get(s.sessionId) === attempt),
          'paired sessions must share one board')
        check(!seals.size || attempt.board === seals, 'paired collection requires a fresh board')
      }
      const now = Date.now()
      if (attempt?.expected) {
        check(pin && !seals.size && !attempt.staged.has(sessionId), 'expected fresh pinned intake')
        if (!attempt.board) {
          attempt.board = seals
          attempt.findings = new Map(findings)
        }
        check(attempt.board === seals, 'paired intake must use one board')
        const receipt = validateReceipt(reference, task, pin, issuedAt, now, attempt.staged)
        const findingIds = collect(rows, task.reviewerId, sessionId, attempt.findings)
        const stored = attempt.findings.get(findingIds[0])
        check(findingIds.length === 1 && stored?.payload.sessionId === sessionId &&
          Buffer.from(stored.payload.text, 'utf8').equals(attempt.expected.get(sessionId)),
          'board intake differs from terminal reply')
        attempt.staged.set(sessionId, { ...task, runId:receipt.runHash, receipt, findingIds,
          sealedAt:new Date(now).toISOString() })
        if (attempt.staged.size === sessions.length) attempt.commit = () => {
          expect('sealed collection')
          check(!seals.size, 'paired intake requires a fresh board')
          for (const [key, row] of attempt.findings) findings.set(key, row)
          for (const [key, seal] of attempt.staged) seals.set(key, seal)
        }
        return
      }
      const receipt = pin ? validateReceipt(reference, task, pin, issuedAt, now, seals) : null
      const runId = receipt ? receipt.runHash : reference
      if (!receipt && runId !== null) {
        nonblank(runId)
        check(![...seals.values()].some(s => s.runId === runId), 'duplicate run')
      }
      const findingIds = collect(rows, task.reviewerId, sessionId)
      seals.set(sessionId, { ...task, runId, receipt, findingIds, sealedAt:new Date(now).toISOString() })
      if (attempt && seals.size === 1) {
        attempt.board = seals
        attempt.abortPartial = () => {
          if (seals.size === 1) phase = 'aborted'
        }
      }
    },
    withdraw(sessionId) {
      expect('sealed collection')
      check(sessions.some(task => task.sessionId === sessionId), 'unknown session')
      phase = 'aborted'
    },
    reveal() {
      expect('sealed collection')
      check(seals.size === sessions.length, 'missing seals')
      persist([...findings.values()])
      events.push(...findings.values())
      phase = 'examination'
      return structuredClone(events)
    },
    challenge(key, actor, text) {
      expect('examination')
      return linked('challenge', key, actor, text)
    },
    rebut(key, actor, text, challengeId) {
      expect('examination')
      check(roster.has(actor), 'reviewer required')
      const challenges = history(key).filter(row => row.type === 'challenge')
      // A reviewer can still dispute a finding before anyone challenges it.
      const extra = { kind:'rebuttal' }
      if (challengeId !== undefined) {
        check(challenges.some(row => row.id === challengeId), 'unknown challenge for finding')
        extra.challengeId = challengeId
      } else {
        check(challenges.length < 2, 'choose a challenge for this finding')
        if (challenges.length === 1) extra.challengeId = challenges[0].id
      }
      return linked('dissent', key, actor, text, extra)
    },
    beginVerification() {
      expect('examination')
      phase = 'verification'
    },
    evidence(key, actor, text, record = null, response) {
      expect('verification')
      if (record !== null) {
        check(record.schemaVersion === 1 && record.projectId === projectId &&
          record.revision === revision, 'wrong evidence scope')
        nonblank(record.id)
        const copy = JSON.parse(JSON.stringify(record))
        check(isDeepStrictEqual(copy, record), 'lossless JSON required')
        record = copy
      }
      const extra = { record }
      if (response !== undefined) {
        const { challengeId, proofResultId } = response ?? {}
        check(history(key).some(row => row.type === 'challenge' && row.id === challengeId),
          'unknown challenge for finding')
        const original = findings.get(key).payload.proofResultId
        check(record && record.id === proofResultId &&
          (original === undefined || original === proofResultId), 'wrong Proof response')
        // Compact records may omit observation details. Supplied references
        // must agree with one another and with any original finding pin.
        const pinned = findings.get(key).payload.observationId
        const matches = id => typeof id === 'string' && id.length > 0 &&
          id.trim() === id && id.isWellFormed() && !id.includes(String.fromCharCode(0)) &&
          (pinned === undefined || id === pinned)
        const explicit = Object.hasOwn(record, 'observationId')
        if (explicit) check(matches(record.observationId), 'wrong observation ID')
        if (Object.hasOwn(record, 'observation')) {
          const obs = record.observation
          check(obs?.schemaVersion === 1 && obs.projectId === projectId &&
            obs.revision === revision && matches(obs.id) &&
            (!explicit || record.observationId === obs.id), 'wrong observation reference')
        }
        Object.assign(extra, { challengeId, proofResultId })
      }
      return linked('evidence', key, actor, text, extra)
    },
    verify(key, actor, outcome, text, evidenceIds = [], limits) {
      expect('verification')
      const prior = history(key)
      check(!roster.has(actor) && actor !== 'fixture' &&
        !prior.some(e => e.type === 'challenge' && e.actor === actor), 'independent verifier required')
      check(outcomes.includes(outcome) && !resolved.includes(status(key)), 'invalid or final outcome')
      check(Array.isArray(evidenceIds), 'expected evidence IDs')
      const ids = [...evidenceIds]
      check(ids.every(eid => prior.some(e => e.type === 'evidence' && e.id === eid)), 'invalid evidence')
      check(ids.length || !(resolved.includes(outcome) || outcome === 'conditionally accepted'), 'missing evidence')
      const decision = { outcome, evidenceIds:ids }
      if (!resolved.includes(outcome)) {
        decision.nextEvidence = nonblank(limits?.nextEvidence)
        if (outcome === 'conditionally accepted' || limits.conditions !== undefined) {
          decision.conditions = nonblank(limits.conditions)
        }
      }
      return linked('disposition', key, actor, text, decision)
    },
    dissent(key, actor, text) {
      expect('verification')
      check(roster.has(actor) && result(key), 'reviewer and disposition required')
      return linked('dissent', key, actor, text, { kind:'dissent' })
    },
    escalate(key, actor, text) {
      expect('verification')
      check(!resolved.includes(status(key)) && history(key).some(e => e.type === 'challenge'),
        'unresolved challenge required')
      return linked('challenge', key, actor, text, { kind:'escalation' })
    },
    instructorInbox() {
      check(['verification','reported'].includes(phase), 'not revealed')
      return [...findings.keys()].filter(key => !resolved.includes(status(key)) &&
        history(key).some(e => e.payload.kind === 'escalation')).map(key => ({
          ...base, id:key, checkrideId:id, scope, text:findings.get(key).payload.text, ...conclusion(key),
          timeline:history(key).map(({ id, type, timestamp, actor, payload }) =>
            ({ id, type:payload.kind ?? type, timestamp, actor, text:payload.text }))
        }))
    },
    report() {
      check(['verification','reported'].includes(phase), 'verification required')
      const conclusions = [...findings.keys()].map(conclusion)
      phase = 'reported'
      return structuredClone({ ...packet, seals:[...seals.values()], events, conclusions })
    }
  })
}

// The coordinator loads the latest protected roster, never a student copy.
export function createProjectCheckride(spec, protectedRoster, minimum = protectedRoster.minimum) {
  const { projectId, required, minimum: floor } = protectedRoster
  check(projectId === spec.projectId, 'wrong roster project')
  check(Number.isSafeInteger(floor) && floor >= 2 && minimum >= floor, 'reduced or invalid minimum')
  const board = createCheckride(spec, { ...protectedRoster, required, minimum })
  const roster = { projectId, minimum, required: board.sessions.map(task => task.reviewerId) }
  return { board, roster }
}

// Coordinator only. Bind the trusted grant reader once, not per request.
export function instructorReferences(board, readGrant) {
  return (recipient, findingId) => {
    if (typeof recipient !== 'string' || !recipient.trim() || typeof readGrant !== 'function') return null
    const item = board.instructorInbox().find(row => row.findingId === findingId)
    if (!item) return null
    const { projectId, revision, checkrideId } = item
    const key = { projectId, revision, checkrideId, findingId, recipient }
    const grant = readGrant({ ...key })
    if (grant?.authorized !== true || !Object.keys(key).every(k => grant[k] === key[k])) return null
    const ref = grant.reference
    return typeof ref === 'string' && /^conversation:[a-zA-Z0-9_-]{1,80}$/.test(ref) ? ref : null
  }
}
