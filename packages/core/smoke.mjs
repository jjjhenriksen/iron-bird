import assert from 'node:assert/strict'
import { normalizeConfiguration, encodeManifest, decodeManifest } from './index.mjs'

const snapshot = normalizeConfiguration('ui', {
  schemaVersion:1, projectId:'demo', id:'initial', revision:1, name:'Smoke'
})
assert.deepEqual(decodeManifest(encodeManifest(snapshot)), snapshot)
