import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'

const hash = text => createHash('sha256').update(text).digest()

export function fixture(seed, schema) {
  if (!Number.isSafeInteger(seed) || seed < 0 || Object.is(seed, -0)) {
    throw new Error('Expected a nonnegative integer seed')
  }
  if (!['bore/1', 'bore/2'].includes(schema)) throw new Error('Unknown fixture schema')

  const bytes = hash('synthetic-bore:' + seed)
  const measurements = Array.from({ length: 8 }, (_, i) => {
    const reading = { specimen: 'S' + (i + 1), diameterUm: 9960 + bytes[i] % 81 }
    if (schema === 'bore/2') reading.uncertaintyUm = 1 + bytes[i + 8] % 10
    return reading
  })
  const data = { synthetic: true, schema, seed, measurements }
  return { data, sha256: hash(JSON.stringify(data)).toString('hex') }
}

export function reuseFixture(saved, seed, schema) {
  const expected = fixture(seed, schema)
  if (!isDeepStrictEqual(saved, expected)) throw new Error('Fixture mismatch: regenerate')
  return expected.data
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [, , raw, schema] = process.argv
  if (!/^(0|[1-9][0-9]*)$/.test(raw)) throw new Error('Expected a decimal seed')
  console.log(JSON.stringify(fixture(Number(raw), schema)))
}
