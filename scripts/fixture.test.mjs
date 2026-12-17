import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { fixture, reuseFixture } from './fixture.mjs'

test('two clean processes reproduce the pinned synthetic payload', () => {
  const run = () => execFileSync(process.execPath,
    [import.meta.dirname + '/fixture.mjs', '42', 'bore/2'], { encoding: 'utf8' })
  const output = run()
  assert.equal(run(), output)
  const saved = JSON.parse(output)
  assert.equal(saved.sha256, '2633b6382e34ab5afd0da0e1d5f79c491241b68d6ee24e6c4e97caa4748b4015')
  assert.equal(reuseFixture(saved, 42, 'bore/2').synthetic, true)
})

test('require regeneration across versions, even with a relabeled envelope', () => {
  const old = fixture(42, 'bore/1')
  const current = fixture(42, 'bore/2')
  assert.notEqual(old.sha256, current.sha256)
  assert.throws(() => reuseFixture(old, 42, 'bore/2'), /regenerate/)
  old.data.schema = 'bore/2'
  old.sha256 = current.sha256
  assert.throws(() => reuseFixture(old, 42, 'bore/2'), /regenerate/)
  assert.equal(reuseFixture(current, 42, 'bore/2').measurements[0].uncertaintyUm, 10)
})

test('reject bad parameters, changed seed, digest or measurement', () => {
  for (const seed of [-1, -0, 0.1, '42', NaN, 2 ** 53]) {
    assert.throws(() => fixture(seed, 'bore/1'), /seed/)
  }
  assert.throws(() => fixture(0, 'bore/3'), /schema/)
  const saved = fixture(0, 'bore/1')
  assert.throws(() => reuseFixture(saved, 1, 'bore/1'), /regenerate/)
  assert.throws(() => reuseFixture({ ...saved, sha256: '' }, 0, 'bore/1'), /regenerate/)
  saved.data.measurements[0].diameterUm++
  assert.throws(() => reuseFixture(saved, 0, 'bore/1'), /regenerate/)
})
