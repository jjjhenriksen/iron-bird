import { createHash } from 'node:crypto'

const digest = text => createHash('sha256').update(text).digest('hex')
const source = '/ib-private/source'
const output = '/tmp/torque'
const inputPin = digest('12 2\n')
const resultPin = digest('24\n')

// Disposable synthetic fixture only. Never probe writes against real evidence.
export async function checkCalculation(run) {
  async function check(path, pin) {
    const r = await run(['sha256sum', path])
    if (r.error || r.signal !== null || r.status !== 0 || r.stderr !== '' ||
        r.stdout !== pin + '  ' + path + '\n') throw Error('Unconfirmed digest')
  }
  const write = path => run(['sh', '-c',
    'read force arm < /ib-private/source && echo "$((force * arm))" | tee "$1"', 'calc', path])
  await check(source, inputPin)
  const derived = await write(output)
  if (derived.error || derived.signal !== null || derived.status !== 0 ||
      derived.stderr !== '' || derived.stdout !== '24\n') throw Error('Calculation failed')
  await check(output, resultPin)
  const denied = await write(source)
  if (denied.error || denied.signal !== null || denied.status !== 1 ||
      denied.stdout !== '24\n' || denied.stderr !== 'tee: /ib-private/source: Permission denied\n')
    throw Error('Source protection unconfirmed')
  await check(source, inputPin)
  return { inputPin, resultPin, status: 'source-write-refused' }
}
