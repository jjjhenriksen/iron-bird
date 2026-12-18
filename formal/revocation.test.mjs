import test from 'node:test'
import assert from 'node:assert/strict'
import {tenantRegistry} from '../administration/tenants.mjs'

test('expired sessions stay forbidden across 70 tenant interleavings', () => {
  const counts={orders:0,valid:0,revoked:0,misroutes:0}
  function run(order){
    counts.orders++
    const {provision,evidence:e}=tenantRegistry()
    const pair=['A','B'].map(name=>{
      const host=provision(name,'flight')
      const row={schemaVersion:1,projectId:'rig',id:'decision',revision:'B',type:'decision',
        actor:'engineer',timestamp:'2026-12-16T12:00-08:00',source:'drawing',
        payload:{text:'probe-'+name,alternatives:['Defer'],rationale:'Inspect'}}
      host.append(row)
      return {host,row,active:[],expired:[],receipt:null}
    })
    const issue=t=>t.active=['learner','instructor'].map(role=>t.host.issue(role,'same-user'))
    pair.forEach(issue)
    const reads=[s=>e.search(s,'rig','probe-'),s=>[e.inspect(s,'rig','decision')],s=>JSON.parse(e.exportJSON(s,'rig'))]
    function audit(){
      for(const [i,t] of pair.entries())for(const read of reads){
        for(const s of t.expired){
          assert.throws(()=>read(s),/^Error: Forbidden$/)
          counts.revoked++
        }
        for(const s of t.active){
          const check=x=>assert.deepEqual(read(x),[t.row])
          check(s)
          counts.valid++
          const peer=pair[1-i].active[0]
          if(peer){
            assert.throws(()=>check(peer),{code:'ERR_ASSERTION'})
            counts.misroutes++
          }
        }
      }
    }
    audit()
    for(const i of order){
      const t=pair[i]
      if(t.receipt){
        t.host.restore(t.receipt)
        t.receipt=null
        issue(t)
      }else{
        t.receipt=t.host.retire()
        t.expired.push(...t.active)
        t.active=[]
      }
      audit()
    }
    assert(pair.every(t=>t.active.length===2 && t.expired.length===4))
  }
  for(let n=0;n<256;n++){
    const order=n.toString(2).padStart(8,'0')
    if(order.split('1').length===5)run(order)
  }
  assert.equal(counts.orders,70)
  assert.deepEqual(counts, { orders: 70, valid: 4536, revoked: 9072, misroutes: 2856 })
})
