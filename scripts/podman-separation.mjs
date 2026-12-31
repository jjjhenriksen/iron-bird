import { spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { checkSeatFiles } from '../integration/seat-files.mjs'

const input = 'Iron Bird synthetic pre-seal reviewer isolation fixture v1\n'
const digest = text => createHash('sha256').update(text).digest('hex')
const seatUsers = { a: '10001:10001', b: '10002:10002' }
const setup = [
  'umask 077',
  'printf "%s" "$1" > /ib-private/input',
  'printf "%s" "$2" > /ib-private/a',
  'printf "%s" "$3" > /ib-private/b',
  'chmod 0444 /ib-private/input',
  'chmod 0400 /ib-private/a /ib-private/b',
  'chown 10001:10001 /ib-private/a',
  'chown 10002:10002 /ib-private/b',
].join('\n')

const podman = args => spawnSync('podman', args, {
  encoding: 'utf8', timeout: 20000, maxBuffer: 65536,
  env: { ...process.env, LC_ALL: 'C' },
})

// Only the engine transport translates private fixture aliases to real IDs.
// Never retry a launch or operate on a seat whose acknowledgement was lost.
export function ownedPodman(engine = podman) {
  const ids = new Map()
  const label = 'org.ironbird.trial'
  const token = randomUUID()
  let volume
  const ok = result => !result.error && result.status === 0 && result.signal === null
  const refuse = () => { throw Error('Podman ownership unconfirmed') }
  function checkVolume(name) {
    if (!volume || volume !== name) refuse()
    const row = engine(['volume','inspect',name,'--format','{{index .Labels "' + label + '"}}'])
    if (!ok(row) || row.stdout.trim() !== token) refuse()
  }
  return args => {
    const [op, action, name] = args
    if (op === 'volume' && action === 'create') {
      if (volume) refuse()
      const result = engine(['volume','create','--label',label+'='+token,name])
      if (ok(result) && result.stdout.trim() === name) volume = name
      else refuse()
      return result
    }
    if (op === 'volume' && action === 'rm') {
      checkVolume(name)
      volume = undefined
      return engine(args)
    }
    if (op === 'run') {
      checkVolume(args[args.indexOf('--volume')+1].split(':')[0])
      if (args.includes('--rm')) return engine(args)
      const alias = args[args.indexOf('--name')+1]
      if (!args.includes('--detach') || !alias || ids.has(alias)) refuse()
      const result = engine(args)
      if (!ok(result)) return result
      const id = result.stdout.trim()
      if (!/^[a-f0-9]{64}$/.test(id) || [...ids.values()].includes(id)) refuse()
      ids.set(alias,id)
      return result
    }
    if (op === 'exec' || op === 'rm') {
      const alias = op === 'exec' ? action : args.at(-1)
      const id = ids.get(alias)
      if (!id) refuse()
      if (op === 'exec') return engine(['exec',id,...args.slice(2)])
      ids.delete(alias)
      return engine(['rm','--force',id])
    }
    if (op === 'info' || (op === 'image' && action === 'inspect')) return engine(args)
    refuse()
  }
}

export async function qualifyPodmanFiles(image, run = ownedPodman()) {
  if (!/^sha256:[a-f0-9]{64}$/.test(image)) throw Error('Use a cached image ID')
  const call = (args, phase) => {
    const result = run(args)
    if (result.error || result.signal !== null || result.status !== 0)
      throw Error('Podman trial failed: ' + phase)
    return result.stdout.trim()
  }
  const info = call(['info', '--format', '{{.Version.Version}} {{.Host.Security.Rootless}}'], 'engine')
  const [version, rootless] = info.split(' ')
  if (!version || rootless !== 'true') throw Error('Rootless Podman required')
  if (call(['image', 'inspect', image, '--format', '{{.Id}}'], 'cached image').replace(/^sha256:/, '') !== image.slice(7))
    throw Error('Cached image identity unconfirmed')

  const trial = 'ib467-' + randomUUID()
  const names = { a: trial + '-a', b: trial + '-b' }
  const created = []
  const markers = { a: randomUUID(), b: randomUUID() }
  const common = ['--pull=never', '--network=none', '--read-only',
    '--security-opt=no-new-privileges', '--env=LC_ALL=C', '--entrypoint=/bin/sh']
  const pin = digest(input)
  call(['volume', 'create', trial], 'fixture volume')
  try {
    call(['run', '--rm', ...common, '--cap-drop=ALL', '--cap-add=CHOWN',
      '--volume', trial + ':/ib-private:rw', image, '-euc', setup,
      'fixture', input, markers.a, markers.b], 'fixture setup')
    for (const seat of ['a', 'b']) {
      call(['run', '--detach', '--name', names[seat], ...common, '--cap-drop=ALL',
        '--volume', trial + ':/ib-private:ro', '--user', seatUsers[seat],
        image, '-ec', 'exec sleep 180'], 'reviewer seat start')
      created.push(names[seat])
      const uid = call(['exec', names[seat], 'id', '-u'], 'reviewer UID')
      if (uid !== seatUsers[seat].split(':')[0]) throw Error('Reviewer UID mismatch')
      const observed = call(['exec', names[seat], 'sha256sum', '/ib-private/input'], 'shared input')
      if (observed !== pin + '  /ib-private/input') throw Error('Input pin mismatch')
    }
    const counts = await checkSeatFiles(digest(markers.a), digest(markers.b),
      (seat, args) => run(['exec', names[seat], ...args]))
    return { evidence: 'synthetic-container-filesystem', liveCheckride: 'not-run',
      runtime: 'podman', version, rootless: true, image, pin, ...counts }
  } finally {
    const failures = []
    for (const name of created.reverse()) {
      try { call(['rm', '--force', '--ignore', name], 'seat cleanup') }
      catch (err) { failures.push(err) }
    }
    try { call(['volume', 'rm', trial], 'volume cleanup') }
    catch (err) { failures.push(err) }
    if (failures.length) throw Error('Podman cleanup unconfirmed for ' + trial, { cause: failures[0] })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.stdout.write(JSON.stringify(await qualifyPodmanFiles(process.argv[2] ?? '')) + '\n') }
  catch (error) { process.stderr.write(error.message + '\n'); process.exitCode = 1 }
}
