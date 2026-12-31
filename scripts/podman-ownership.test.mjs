import test from 'node:test'
import assert from 'node:assert/strict'
import { ownedPodman } from './podman-separation.mjs'

function fixture() {
  const trace = []
  let owner, answer
  const run = ownedPodman(args => {
    trace.push(args)
    const [op, action] = args
    if (action === 'create') owner = args[3].split('=')[1]
    const stdout = action === 'inspect' ? owner : op === 'run' ? answer : args.at(-1)
    return {signal:null, status:0, stdout}
  })
  run(['volume','create','trial'])
  return {run,trace,replace(){owner='other'},start(alias,reply){
    answer=reply
    run(['run','--detach','--name',alias,'--volume','trial:/ib-private:ro'])
  }}
}

test('use only full original ids, never an alias for cleanup',()=>{
  const {run,trace,start,replace} = fixture()
  const a='a'.repeat(64), b='b'.repeat(64)
  start('left',a)
  start('right',b)
  run(['exec','left','id'])
  run(['rm','--force','--ignore','right'])
  assert.deepEqual(trace.slice(-2),[['exec',a,'id'],['rm','--force',b]])
  assert.throws(()=>run(['rm','right']))
  replace()
  assert.throws(()=>run(['volume','rm','trial']))
  assert.equal(trace.at(-1)[1],'inspect')
})

test('lost or duplicate second launch confirmation cannot authorize removal',()=>{
  for(const reply of ['', 'bad', 'a'.repeat(64)]) {
    const {run,trace,start}=fixture()
    start('left','a'.repeat(64))
    assert.throws(()=>start('right',reply))
    assert.throws(()=>run(['rm','--force','right']))
    assert.throws(()=>run(['exec','right','id']))
    assert.ok(!trace.some(a=>a[0]==='rm'||a[0]==='exec'))
  }
})
