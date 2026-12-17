import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'

function pinned(value) {
  return typeof value === 'string' && value.trim() === value &&
    value.length > 0 && !/^(unknown|latest|pending|tbd)$/i.test(value)
}

// expected comes from the evaluation plan, never from the submitted dataset.
export function scoreDataset(expected, input, score) {
  const { sourceUrl, licenseStatus, sha256, units, referenceVersion } = expected ?? {}
  const source = pinned(sourceUrl) && URL.parse(sourceUrl)
  if (source?.protocol !== 'https:' || source.username || source.password ||
      source.href !== sourceUrl || licenseStatus !== 'approved-for-evaluation' ||
      !pinned(sha256) || !/^[a-f0-9]{64}$/.test(sha256) ||
      !pinned(units) || !pinned(referenceVersion)) {
    return { status: 'blocked', reason: 'invalid evaluation plan' }
  }

  const manifest = Object.freeze({ sourceUrl, licenseStatus, sha256, units, referenceVersion })
  if (!isDeepStrictEqual(expected, manifest) || !isDeepStrictEqual(input?.manifest, manifest)) {
    return { status: 'blocked', reason: 'manifest mismatch' }
  }
  const bytes = input.bytes
  if (!(bytes instanceof Uint8Array) || !bytes.byteLength) {
    return { status: 'blocked', reason: 'missing dataset bytes' }
  }
  // Hash and score the same private snapshot, without text normalization.
  const snapshot = new Uint8Array(bytes)
  if (createHash('sha256').update(snapshot).digest('hex') !== sha256) {
    return { status: 'blocked', reason: 'digest mismatch' }
  }
  return { status: 'scored', manifest, score: score(snapshot, manifest) }
}
