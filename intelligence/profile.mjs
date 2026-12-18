import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { calibration } from './calibration.mjs'

const digest = data => createHash('sha256').update(data).digest('hex')
function validate({ specialist, modelPin, evaluation }) {
  if (![specialist, modelPin, evaluation].every(s => typeof s === 'string' && s && s.trim() === s))
    throw TypeError('Missing or invalid profile identity')
}

export function saveProfile(path, { specialist, modelPin, evaluation }, rows) {
  const data = JSON.stringify({ version: 1, synthetic: true, specialist, modelPin, evaluation, rows })
  const snapshot = JSON.parse(data)
  validate(snapshot)
  calibration(snapshot.rows)
  writeFileSync(path, data, { flag: 'wx' })
  return digest(data)
}

export function restoreRating(path, expectedDigest, identity, discipline) {
  validate(identity)
  const data = readFileSync(path)
  if (digest(data) !== expectedDigest) throw Error('Changed profile evidence')
  const snapshot = JSON.parse(data)
  if (snapshot.version !== 1 || snapshot.synthetic !== true) throw Error('Unsupported profile')
  const { specialist, modelPin, evaluation, rows } = snapshot
  validate(snapshot)
  if (specialist !== identity.specialist || modelPin !== identity.modelPin ||
      evaluation !== identity.evaluation) return null
  const domain = calibration(rows).find(group => group.discipline === discipline)
  if (!domain?.buckets.length) return null
  const n = domain.buckets.reduce((sum, bin) => sum + bin.n, 0)
  const correct = domain.buckets.reduce((sum, bin) => sum + bin.correct, 0)
  return { synthetic: true, specialist, modelPin, evaluation, discipline, n, correct,
    accuracy: correct / n, evidence: domain }
}
