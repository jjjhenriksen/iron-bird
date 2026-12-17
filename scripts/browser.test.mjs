import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import { probe } from './browser.mjs'

test('fresh empty profiles are removed after pass and forced failure', () => {
  const paths = new Set()
  function launch(binary, args) {
    const path = args.find(a => a.startsWith('--user-data-dir=')).split('=').slice(1).join('=')
    assert.deepEqual(readdirSync(path), [])
    paths.add(path)
    return { status: 0, stdout: '<output>8</output>private', stderr: 'private' }
  }
  assert.equal(probe('mock', false, launch).status, 'passed')
  const negative = probe('mock', true, launch)
  assert.equal(negative.status, 'failed')
  assert.deepEqual(negative.trace, ['launch', 'dom', 'compare'])
  assert.ok(!JSON.stringify(negative).includes('private'))
  assert.equal(paths.size, 2)
  for (const path of paths) assert.ok(!existsSync(path))
})

test('missing browser blocks; crash, timeout or absent result cannot pass', () => {
  assert.equal(probe().status, 'blocked')
  assert.equal(probe('/nonexistent/iron-bird').status, 'blocked')
  for (const run of [{ status: 1 }, { error: { code: 'ETIMEDOUT' } },
    { status: 0, stdout: '<output></output>' }]) {
    assert.equal(probe('mock', false, () => run).status, 'failed')
  }
})
