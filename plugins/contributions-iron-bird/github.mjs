import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const mediaHeaders = ['-H','Accept: application/vnd.github+json','-H','X-GitHub-Api-Version: 2022-11-28'];

export async function readGitHub(path, paginated = false) {
  const {stdout} = await exec('gh',['api','--hostname','github.com','--method','GET',...mediaHeaders,
    ...(paginated ? ['--paginate','--slurp'] : []),path],
    {timeout:60_000,maxBuffer:24*1024*1024,env:{...process.env,GH_PROMPT_DISABLED:'1'}});
  const payload = JSON.parse(stdout);
  if (!paginated) return payload;
  const pages=typeof paginated==='string' && Array.isArray(payload)?payload.map(page=>page?.[paginated]):payload;
  if (!Array.isArray(pages) || pages.some(page=>!Array.isArray(page))) throw Error('Invalid GitHub pagination response.');
  return pages.flat();
}
