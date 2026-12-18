import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

// Detect distribution drift, not replacement of this module.
const pins = {
  "author": [
    "implementation.md",
    "d8c43a6f73006dfd5d96b8d30619ac0972fc67790ad89fcf3d61f434d682ff86"
  ],
  "reviewer": [
    "reviewer.md",
    "91299cb933bf4e103a1e8da266079fa3dc66424c3ee63d9cb72f81c36c688d95"
  ],
  "verifier": [
    "verifier.md",
    "fa6e9188cc49e2e8ba227c5219390f51030a33241822d113e87a8cc367e3db9f"
  ]
}

export function loadTemplates() {
  return Object.freeze(Object.fromEntries(Object.entries(pins).map(([role, [file, expected]]) => {
    const bytes = readFileSync(new URL(file, import.meta.url))
    if (createHash('sha256').update(bytes).digest('hex') !== expected)
      throw Error('Template mismatch: ' + role)
    return [role, bytes.toString('utf8')]
  })))
}
