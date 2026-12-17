import test from 'node:test'
import assert from 'node:assert/strict'
import { scoreDataset } from './dataset-manifest.mjs'

const plan = {
  sourceUrl: 'https://example.invalid/synthetic.csv',
  licenseStatus: 'approved-for-evaluation',
  sha256: '81bf9fa83c6f7f151bd491a98cd7d933de3965289e3ebd77c6c425f7eaa16392',
  units: 'x:s,y:m', referenceVersion: 'synthetic-v1'
}
const fixture = () => ({ manifest: { ...plan }, bytes: Buffer.from('x,y\n1,2\n') })

function blocked(expected, input, reason) {
  const result = scoreDataset(expected, input, () => assert.fail('unexpected scoring'))
  assert.deepEqual(result, { status: 'blocked', reason })
}

test('synthetic case scores the exact pinned snapshot and retains audit fields', () => {
  const input = fixture()
  const result = scoreDataset(plan, input, (bytes, manifest) => {
    input.bytes.fill(0)
    input.manifest.units = 'changed'
    assert.deepEqual(manifest, plan)
    return Number(Buffer.from(bytes).toString() === 'x,y\n1,2\n')
  })
  assert.deepEqual(result, { status: 'scored', score: 1, manifest: plan })
})

test('one changed byte blocks scoring even with unchanged metadata', () => {
  const input = fixture()
  input.bytes[6] ^= 1
  blocked(plan, input, 'digest mismatch')
  for (const bytes of [undefined, '', Buffer.alloc(0), 'x,y\n1,2\n']) {
    blocked(plan, { ...fixture(), bytes }, 'missing dataset bytes')
  }
})

test('every submitted pin is mandatory and must match the independent plan', () => {
  for (const [key, value] of Object.entries({
    sourceUrl: 'https://example.invalid/other', licenseStatus: 'pending',
    sha256: '0'.repeat(64), units: 'x:s,y:mm', referenceVersion: 'synthetic-v2'
  })) {
    const input = fixture()
    input.manifest[key] = value
    blocked(plan, input, 'manifest mismatch')
    delete input.manifest[key]
    blocked(plan, input, 'manifest mismatch')
  }
})

test('agreement on invalid pins is insufficient', () => {
  for (const patch of [{ sourceUrl: 'file:///tmp/data' }, { sourceUrl: 'not a URL' },
    { licenseStatus: 'unknown' }, { sha256: 'abc' }, { units: ' ' },
    { referenceVersion: 'latest' }, { units: null }]) {
    const manifest = { ...plan, ...patch }
    blocked(manifest, { ...fixture(), manifest }, 'invalid evaluation plan')
  }
})
