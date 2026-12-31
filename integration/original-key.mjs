// KnownHostsCommand on an isolated OpenSSH client. The proxy authenticates
// the current object. This second check admits only the original public key.
import { createHash } from 'node:crypto'

const [alias, expected, reason, blob] = process.argv.slice(2)
if (reason === 'ORDER') process.exit(0)
if (reason !== 'HOSTNAME' || !/^openshell-[a-z0-9-]+[.]default$/.test(alias) ||
    !/^[A-Za-z0-9+/]{68}$/.test(blob)) process.exit(1)
const bytes = Buffer.from(blob, 'base64')
const prefix = Buffer.from('0000000b7373682d6564323535313900000020','hex')
if (!bytes.subarray(0,prefix.length).equals(prefix) ||
    'SHA256:' + createHash('sha256').update(bytes).digest('base64').slice(0,-1) !== expected)
  process.exit(1)
process.stdout.write(alias + ' ssh-ed25519 ' + blob + '\n')
