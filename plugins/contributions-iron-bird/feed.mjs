import {randomUUID} from 'node:crypto';
import {writeFile, rename, unlink} from 'node:fs/promises';
import {isAbsolute} from 'node:path';
import {readGitHub} from './github.mjs';

export async function collect(repository,number,read=readGitHub) {
  if(typeof repository!=='string'||!/^[-a-z0-9]+\/[-a-z0-9_.]+$/i.test(repository)||
     ['.','..'].includes(repository.split('/')[1])||!Number.isSafeInteger(number)||number<1)
    throw Error('Configure a GitHub owner/repository and PR number.');
  const pr='repos/'+repository+'/pulls/'+number;
  const first=await read(pr);
  const head=first?.head?.sha;
  if(first?.number!==number||first.base?.repo?.full_name?.toLowerCase()!==repository.toLowerCase()||
     !/^[0-9a-f]{40}$/.test(head??''))throw Error('Could not verify PR identity.');
  const [reviews,checks]=await Promise.all([
    read(pr+'/reviews?per_page=100',true),
    read('repos/'+repository+'/commits/'+head+'/check-runs?per_page=100', 'check_runs'),
  ]);
  const after=await read(pr);
  if(after.head?.sha!==head)throw Error('PR head changed. Retry.');
  const records=[];
  for(const r of reviews)if(r.commit_id===head && Number.isSafeInteger(r.id) && r.id>0 && r.submitted_at &&
    ['APPROVED','CHANGES_REQUESTED','COMMENTED','DISMISSED'].includes(r.state))
    records.push({kind:'review',key:r.id,status:r.state});
  for(const c of checks)if(c.head_sha===head && Number.isSafeInteger(c.id) && c.id>0)
    records.push({kind:'check',key:c.id,label:String(c.name??'Check').slice(0,120),
      status:c.status==='completed'?(c.conclusion??'unknown'):c.status});
  return {version:1,provider:'iron-bird',repository:repository.toLowerCase(),number,head,
    fetchedAt:new Date().toISOString(),records:records.slice(0,150)};
}

export async function refresh(config) {
  if(typeof config.output!=='string'||!isAbsolute(config.output))throw Error('Configure an absolute output path in a private directory.');
  const feed=await collect(config.repository,config.number);
  const tmp=config.output+'.'+randomUUID()+'.tmp';
  await writeFile(tmp,JSON.stringify(feed),{flag:'wx',mode:0o600});
  try {await rename(tmp,config.output);}catch(e){await unlink(tmp);throw e;}
  return {records:feed.records.length};
}
