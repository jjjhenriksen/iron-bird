import test from 'node:test';
import assert from 'node:assert/strict';
import {collect} from './feed.mjs';
const head='a'.repeat(40),other='b'.repeat(40);
const pr={number:3,head:{sha:head},base:{repo:{full_name:'org/iron-bird'}}};
test('exports only reviews and checks for the verified PR head',async()=>{
 const out=await collect('org/iron-bird',3,async(path,pages)=>{
  if(path.includes('/reviews'))return [{id:1,commit_id:head,state:'APPROVED',submitted_at:'now',body:'private'},{id:2,commit_id:other,state:'APPROVED',submitted_at:'now'}];
  if(path.includes('/check-runs')){assert.equal(pages,'check_runs');return [{id:7,head_sha:head,status:'in_progress',conclusion:'success',name:'Fixture check'}];}
  return pr;
 });
 assert.deepEqual(out.records,[{kind:'review',key:1,status:'APPROVED'},{kind:'check',key:7,label:'Fixture check',status:'in_progress'}]);
 assert.equal(out.head,head);
});
test('fails closed if the PR moves during collection',async()=>{
 let calls=0;
 await assert.rejects(collect('org/iron-bird',3,async path=>path.endsWith('/3')?(++calls===1?pr:{...pr,head:{sha:other}}):[]),/head changed/);
});
