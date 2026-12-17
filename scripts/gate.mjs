import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {issueStyle, prStyle} from './style.mjs'

export function issueLinks(body) {
  const matches = body.matchAll(/(?:^|\s)#([1-9]\d*)\b/g)
  const ids = [...new Set(Array.from(matches, m => m[1]))]
  if (!ids.length) throw new Error('Expected a local issue reference in PR body')
  return ids
}

function checkPR(number) {
  if (!/^[1-9]\d*$/.test(number)) throw new Error('Expected PR number')
  const repo = 'jjjhenriksen/iron-bird'
  const read = path => JSON.parse(execFileSync('gh', ['api', 'repos/' + repo + path]))
  const pr = read('/pulls/' + number)
  for (const id of prStyle(pr)) {
    const issue = read('/issues/' + id)
    if (issue.pull_request || issue.created_at > pr.created_at)
      throw new Error('Expected pre-existing issue #' + id)
    issueStyle(issue)
    console.log('Issue verified #' + id)
  }
}

export function smoke(root = 'packages') {
  let count = 0
  for (const dir of readdirSync(root, {withFileTypes:true})) {
    if (!dir.isDirectory()) continue
    const source = join(root, dir.name)
    const entry = ['smoke.mjs', 'index.mjs'].find(file => existsSync(join(source, file)))
    if (!entry) throw new Error('Missing standalone entry: ' + source)
    const cwd = mkdtempSync(join(tmpdir(), 'iron-bird-'))
    try {
      cpSync(source, cwd, {recursive:true, filter:path => !path.endsWith('/node_modules')})
      execFileSync(process.execPath, [entry], {cwd, stdio:'inherit', timeout:30000})
      console.log('Standalone OK:', dir.name, entry)
      count++
    } finally {
      rmSync(cwd, {recursive:true, force:true})
    }
  }
  if (!count) throw new Error('No packages found')
}

if (import.meta.main) {
  if (process.argv[2] === 'pr') checkPR(process.argv[3])
  else if (process.argv[2] === 'smoke') smoke()
  else throw new Error('Use smoke or pr NUMBER')
}
