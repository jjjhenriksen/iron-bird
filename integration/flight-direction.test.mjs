// Simulated host and single-consumer dispatch. Never run an implementation.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {registerFlightDirection,armFlightDirection} from './flight-direction.mjs'

function fixture() {
  const auth={actor:'owner:1',workspace:'one'}
  let active=true, factory, rows, starts=0, direction
  const flight={checkrideId:'board',dispatch(record){starts++;direction=record;return true}}
  const request={projectId:'flight',checkrideId:'board',challengeId:'c',pin:'case',
    findingId:'duration',dispositionId:'decision',action:'correct-duration',revision:2}
  registerFlightDirection({registerTool(fn){factory=fn}},flight,ctx=>{
    assert.ok(ctx.owner)
    return {actor:ctx.actor,workspace:ctx.workspace}
  })
  const invoke=(parameters={},other={})=>factory({...auth,owner:true,...other}).execute('call',{...request,...parameters})
  const events=[{}, {id:'duration',type:'finding',payload:{injected:false}}, {},
    {type:'challenge',id:'c',actor:auth.actor,payload:{findingId:'label'}},{},{},{},{},
    {id:'decision',type:'disposition',payload:{outcome:'upheld',findingId:'duration'}}]
  const archive=rows=JSON.stringify(events)
  const arm=()=>armFlightDirection({flight,valid:()=>active,dispose:()=>{active=false},
    auth,archive,read:()=>rows,report:{events,projectId:'flight',id:'board',revision:1},challengeId:'c',pin:'case'})
  return {arm,invoke,close(){active=false},drift(){rows+=' '},count:()=>starts,record:()=>direction}
}
test('Challenge alone, no direction and different owner never start a correction',async()=>{
  const f=fixture()
  await assert.rejects(f.invoke())
  f.arm()
  assert.equal(f.count(),0)
  for(const other of [{owner:false},{actor:'reviewer'},{workspace:'new'}])await assert.rejects(f.invoke({},other))
  for(const change of [{student:'other'},{action:'other'},{projectId:'other'},{pin:'other'},
    {checkrideId:'copy'},{revision:1},{challengeId:'old'},{findingId:'label'},{dispositionId:'late'}])
    await assert.rejects(f.invoke(change))
  assert.equal(f.count(),0)
  const [one,two]=await Promise.allSettled([f.invoke(),f.invoke()])
  assert.equal(one.status,'fulfilled');assert.equal(two.status,'rejected')
  assert.equal(f.count(),1)
  assert.deepEqual(f.record(),{id:one.value.details.directionId,student:'owner:1',projectId:'flight',
    findingId:'duration',dispositionId:'decision',revision:2,action:'correct-duration'})
})
test('Replaced original session or altered journal invalidates direction',async()=>{
  for(const fault of ['close','drift']){
    const f=fixture();f.arm();f[fault]()
    await assert.rejects(f.invoke())
    assert.equal(f.count(),0)
  }
})
