import test from 'node:test'
import assert from 'node:assert/strict'
import {atomicPR, leafIssue, sections, forms} from './style.mjs'

const pr = {title:'fix: preserve arrival dates',body:'Related: #26\n'+
  sections.map(h=>'## '+h+'\nSpecific outcome.').join('\n')}
test('one target; reject bundles, foreign IDs and closing keywords',()=>{
  assert.deepEqual(atomicPR(pr),['26'])
  for(const link of ['', 'issue 1', 'other/repo#1', '#0', '#123x','Related: #26, #27',
    'Related: #26\nRelated: #27','Related: #26\nFixes #27','Related: #26\nRefs #27',
    'Related: #26\nhttps://github.com/jjjhenriksen/iron-bird/issues/27'])
    assert.throws(()=>atomicPR({...pr,body:pr.body.replace('Related: #26',link)}))
})

test('accept only known open demo leaves',()=>{
  const leaf = {state:'open',sub_issues_summary:{total:0},milestone:{number:1},
    title:'[Feature]: correct elapsed time',body:forms.Feature.map(h=>'### '+h+'\nExample.').join('\n')}
  leafIssue(leaf)
  for(const patch of [{state:'closed'},{sub_issues_summary:{total:1}},
    {sub_issues_summary:null},{milestone:null},{milestone:{number:2}}])
    assert.throws(()=>leafIssue({...leaf,...patch}))
})
