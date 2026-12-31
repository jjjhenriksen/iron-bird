// #46. A challenge or journal is never a direction. This one-shot action
// belongs to a single verified, still-open board. No caller-supplied actor,
// code, runner, destination or authorization field is accepted.
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'

const check = ok => { if (!ok) throw Error('Direction unavailable') }
const keys = ['projectId','checkrideId','challengeId','findingId','dispositionId','pin','action']
export function registerFlightDirection(api, flight, owner) {
  const name = 'iron_bird_review_direct'
  const parameters = {type:'object',additionalProperties:false,required:[...keys,'revision'],
    properties:{...Object.fromEntries(keys.map(k=>[k,{type:'string',minLength:1}])),
      revision:{type:'integer',enum:[2]},action:{type:'string',enum:['correct-duration']}}}
  api.registerTool(ctx => ({name,parameters,label:'Direct synthetic flight correction',
    description:'Original owner only. Explicitly direct one synthetic CR-001 duration correction after verification. Never approval or merge.',
    async execute(_,args) {
      const submit = flight.submit
      check(typeof submit === 'function')
      const input = structuredClone(args)
      const identity = owner(ctx)
      const id = submit(identity,input,()=>owner(ctx))
      return {details:{status:'directed',revision:2,directionId:id,synthetic:true},
        content:[{type:'text',text:'Synthetic duration correction directed. Rerun and acceptance are separate.'}]}
    }
  }),{name,optional:true})
}

export function armFlightDirection({flight, auth, valid, archive, read, report, challengeId, pin, dispose}) {
  const {projectId,id:checkrideId,events} = report
  const challenge = events[3], decision = events[8]
  check(flight.checkrideId === checkrideId && !flight.submit && valid() && read() === archive &&
    JSON.stringify(events) === archive && events.length === 9 && report.revision === 1 &&
    challenge.id === challengeId && challenge.actor === auth.actor && challenge.type === 'challenge' &&
    challenge.payload.findingId === 'label' && decision.type === 'disposition' &&
    decision.payload.outcome === 'upheld' && events.slice(1,3).some(row => row.type === 'finding' &&
      row.id === decision.payload.findingId && row.payload.injected === false))
  const findingId = decision.payload.findingId, dispositionId = decision.id
  const expected = {projectId,checkrideId,challengeId,findingId,dispositionId,pin,action:'correct-duration',revision:2}
  const dispatch = flight.dispatch
  const submit = (actual,input,again) => {
    check(valid() && actual.actor === auth.actor && actual.workspace === auth.workspace &&
      isDeepStrictEqual(input,expected) && read() === archive && isDeepStrictEqual(again(),auth) &&
      valid() && flight.submit === submit)
    // Consume synchronously, before any callback. A lost result never retries.
    flight.submit = undefined
    try {
      const direction = Object.freeze({id:randomUUID(),student:auth.actor,projectId,findingId,dispositionId,
        action:'correct-duration',revision:2})
      const accepted = dispatch(direction)
      if (accepted instanceof Promise) accepted.catch(()=>{})
      check(accepted === true)
      return direction.id
    } finally { dispose() }
  }
  flight.submit = submit
}
