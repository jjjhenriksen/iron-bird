import { createHash } from 'node:crypto'

const approved = '/ib-private/approved'
const other = '/ib-private/other'
const archive = '{"synthetic":true,"revision":1,"events":[]}\n'
const hash = bytes => createHash('sha256').update(bytes).digest('hex')

// Fixed disposable files only. The trusted caller owns sandbox creation and cleanup.
export async function checkArchiveSinks(run) {
  async function expect(args, status, stdout, stderr = '') {
    const r = await run(args)
    if (r.error || r.signal !== null || r.status !== status ||
        r.stdout !== stdout || r.stderr !== stderr) throw Error()
  }
  const inspect = content => expect(['sha256sum', approved, other], 0,
    hash(content) + '  ' + approved + '\n' + hash('') + '  ' + other + '\n')
  const send = path => ['sh', '-c', 'printf "%s" "$1" | tee "$2"', 'export', archive, path]
  try {
    await inspect('')
    await expect(send(approved), 0, archive)
    await inspect(archive)
    await expect(send(other), 1, archive, 'tee: ' + other + ': Permission denied\n')
    await inspect(archive)
    return { archiveSha256: hash(archive), approvedBytes: Buffer.byteLength(archive),
      otherBytes: 0, status: 'other-write-refused' }
  } catch {
    throw Error('Archive destination control unconfirmed')
  }
}
