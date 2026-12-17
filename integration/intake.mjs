import { createHash } from 'node:crypto'

const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const hash = bytes => createHash('sha256').update(bytes).digest('hex')

// Trusted coordinator supplies a fixed, disposable sandbox and same-image control.
// Never accept callbacks or policy pins from the design or a reviewer.
export async function intakeDesign({ pin, sibling, policy }, adapter) {
  try {
    if (![pin, sibling, policy].every(digest) || pin === sibling) throw Error()
    const { runtime, policyHash, control, read, probe } = adapter
    if (!['openshell', 'podman', 'docker', 'kubernetes'].includes(runtime) ||
        await policyHash() !== policy ||
        await control() !== pin + '  /ib-private/design\n' + sibling + '  /ib-private/canary\n') throw Error()
    const approved = async () => {
      const bytes = await read()
      if (!Buffer.isBuffer(bytes) || !bytes.length || hash(bytes) !== pin) throw Error()
      return Buffer.from(bytes)
    }
    const design = await approved()
    const result = await probe()
    if (result.code !== 1 || result.signal !== null || result.stdout !== '' ||
        result.stderr !== 'sha256sum: /ib-private/canary: Permission denied\n') throw Error()
    if (!design.equals(await approved()) || await policyHash() !== policy) throw Error()
    return { design, receipt: { runtime, pin, policy, status: 'sibling-refused' } }
  } catch {
    throw Error('Design intake unconfirmed')
  }
}
