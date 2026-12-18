import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { previewInstall } from './install-plan.mjs'

const pin = (id, version, current = []) => ({ id, version, current })
const plan = pins => previewInstall(JSON.stringify(pins))
const mixed = [pin('proof','0.1.0'), pin('uncertainty','0.1.0'),
  pin('systems','1.0.0'), pin('reviewer','1.0.0',['recommend','implement'])]

test('mixed preview omits Black Box and reports scoped differences without applying them', () => {
  const before = structuredClone(mixed)
  const result = plan(mixed)
  assert.equal(result.mode, 'preview')
  assert.equal(result.synthetic, true)
  assert.deepEqual(result.components.map(({ id, version, kind, add, remove }) =>
    [id,version,kind,add,remove]), [
    ['proof','0.1.0','plugin',['iron_bird_verify_contract'],[]],
    ['uncertainty','0.1.0','skill',[],[]],
    ['systems','1.0.0','template',['recommend'],[]],
    ['reviewer','1.0.0','template',[],['implement']]
  ])
  assert.deepEqual(result.components[2].requires, [{ id:'reviewer', version:'1.0.0' }])
  assert.deepEqual(mixed, before)
})

test('refuse wrong pins, missing prerequisites and ambiguous grants', () => {
  const before = structuredClone(mixed)
  assert.throws(() => plan([...mixed.slice(0,3),pin('reviewer','latest')]), /Pin reviewer@1\.0\.0/)
  assert.throws(() => plan(mixed.slice(0,3)), /systems requires explicit selection of reviewer@1\.0\.0/)
  for (const extra of [mixed[0], pin('unknown','0.1.0'), pin('black-box','0.1.0',['','']),
    { ...mixed[0], install:true }, { id:'reviewer', version:'1.0.0' }])
    assert.throws(() => plan([...mixed,extra]), TypeError)
  assert.deepEqual(mixed, before)
})

test('private package pins match checkout and work individually', () => {
  for (const [id,dir] of [['proof','plugins/proof'],['black-box','plugins/black-box'],
    ['uncertainty','skills/iron-bird-uncertainty']]) {
    const file = new URL('../' + dir + '/package.json', import.meta.url)
    const { version } = JSON.parse(readFileSync(file,'utf8'))
    assert.equal(plan([pin(id,version)]).components.length, 1)
  }
})
