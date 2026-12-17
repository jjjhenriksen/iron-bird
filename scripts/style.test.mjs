import test from 'node:test'
import assert from 'node:assert/strict'
import {forms, sections, prStyle, issueStyle} from './style.mjs'
const body = 'Related: #57\n'+sections.map(s=>'## '+s+'\nObserved result.').join('\n')
const title = 'fix: show failed checks'
test('visible PR fields and evidence are mandatory',()=>{
  assert.deepEqual(prStyle({title,body}),['57'])
  assert.throws(()=>prStyle({title:'update',body}))
  for(const bad of [body.replace('Related: #57','<!-- Related: #57 -->'),
    body.replace('Related: #57','~~~\nRelated: #57\n~~~'),
    body.split('## Evidence')[0],body.split('## Evidence')[0]+'## Evidence\nTBD'])
    assert.throws(()=>prStyle({title,body:bad}))
})
for(const [type,fields] of Object.entries(forms)) test(type+' requires its own sections',()=>{
  const title = '['+type+']: keep history'
  const body = fields.map(s=>'### '+s+'\nSpecific example.').join('\n')
  issueStyle({title,body})
  assert.throws(()=>issueStyle({title,body:body.replace('Specific example.','<!-- prompt -->')}))
})
