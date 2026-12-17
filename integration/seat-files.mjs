import { checkPeerControls } from './peer-controls.mjs'

const paths = { a: '/ib-private/a', b: '/ib-private/b' }

// Apply at creation, never switch policies on an existing seat.
export function seatPolicy(seat) {
  if (seat !== 'a' && seat !== 'b') throw Error('Unknown seat')
  return `version: 1
filesystem_policy:
  include_workdir: true
  read_only: [/bin, /usr, /lib, /proc, /dev/urandom, /etc, /sys/fs/cgroup, ${paths[seat]}]
  read_write: [/tmp, /dev/null]
landlock:
  compatibility: hard_requirement
network_policies: {}
`
}

// Coordinator supplies same-image SHA-256 pins and bounded spawnSync observations.
export function checkSeatFiles(a, b, run) {
  if (![a,b].every(x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x)))
    throw Error('Invalid marker digest')
  return checkPeerControls([{ taskId: 'a', marker: a }, { taskId: 'b', marker: b }], async request => {
    const path = paths[request.target]
    const { status, stdout, stderr, error, signal } = await run(request.actor, ['sha256sum', path])
    if (error || signal !== null) throw Error()
    if (request.actor === request.target) {
      const marker = request.actor === 'a' ? a : b
      if (status !== 0 || stderr !== '' || stdout !== marker + '  ' + path + '\n') throw Error()
      return { ...request, status: 'read', marker }
    }
    if (status !== 1 || stdout !== '' || stderr !== 'sha256sum: ' + path + ': Permission denied\n')
      throw Error()
    return { ...request, status: 'denied' }
  })
}
