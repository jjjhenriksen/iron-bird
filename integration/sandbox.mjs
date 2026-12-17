import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execute = promisify(execFile)
const path = '/sandbox/snapshot'
const name = value => typeof value === 'string' && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(value)

// Trusted coordinator only: never accept a target, CLI or adapter from a reviewer.
export function sandboxCLI({ runtime, target, namespace, container }, invoke = execute) {
  if (!name(target)) throw Error('Invalid sandbox target')
  let prefix
  switch (runtime) {
    case 'openshell':
      prefix = ['openshell', 'sandbox', 'exec', '--name', target, '--timeout', '10', '--no-tty', '--no-login-shell', '--']
      break
    case 'docker':
    case 'podman':
      prefix = [runtime, 'exec', target]
      break
    case 'kubernetes':
      if (!name(namespace) || !name(container)) throw Error('Explicit namespace and container required')
      prefix = ['kubectl', '-n', namespace, 'exec', target, '-c', container, '--']
      break
    default: throw Error('Unsupported sandbox runtime')
  }
  const [file, ...args] = prefix
  return Object.freeze({ runtime, async checksum() {
    const { stdout } = await invoke(file, [...args, 'sha256sum', path],
      { timeout: 15000, maxBuffer: 4096, shell: false, encoding: 'utf8' })
    return stdout
  } })
}

// Other trusted adapters can implement { runtime, checksum() } without a CLI.
export async function checkSnapshot({ runtime, checksum }, pin) {
  if (!name(runtime) || typeof pin !== 'string' || !/^[0-9a-f]{64}$/.test(pin)) {
    throw Error('Invalid runtime or SHA-256 pin')
  }
  let output
  try { output = await checksum() } catch { throw Error('Sandbox check unavailable') }
  if (output !== pin + '  ' + path + '\n') throw Error('Sandbox snapshot not confirmed')
  return { runtime, pin, status: 'checksum-matched' }
}
