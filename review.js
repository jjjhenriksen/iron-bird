const el=id=>document.getElementById(id)
function buttons(options){
 el('choices').replaceChildren()
 for(const [label,fn] of options){
  const b=document.createElement('button')
  b.textContent=label;b.onclick=fn;el('choices').append(b)
 }
}
const initial=el('events').innerHTML
function move(actor,speaker,line,title,story,event,options,range=false){
 el('actor').src=actor+'.png';el('speaker').textContent=speaker
 el('quote').textContent='“'+line+'”'
 el('title').textContent=title;el('story').textContent=story
 el('reading').hidden=!range
 el('reading').classList.toggle('narrow',range===2)
 el('reading').firstElementChild.textContent=range===2?'10.02–10.04 mm':'10.01–10.07 mm'
 if(event){const li=document.createElement('li');li.textContent=event;el('events').append(li)}
 buttons(options)
 el('title').setAttribute('aria-describedby','quote story'+(range?' reading':''))
 el('title').focus({preventScroll:true});el('review').scrollIntoView()
}
function start(){
 buttons(['Challenge the rejection','Reject the part','Accept the part'].map((label,i)=>[label,()=>move('review-board','Quill / Review Board',
 ['Finally. Someone read the other end of the interval.','Put the scrap bin back. We might need that part.','Nice try. I’m keeping the green stamp.'][i],
 ['Challenge upheld','Rejection unsupported','Acceptance unsupported'][i],
 '10.01 mm is inside the tolerance. 10.07 mm is outside. Neither verdict follows from a range that crosses 10.05 mm. Quill marks it inconclusive.',
 label+' → inconclusive. Request a more precise reading.',[['Ask Pip to measure again',measure]],1)]))
}
function measure(){
 move('proof','Pip / Proof','I turned off the desk fan.','A narrower reading',
 'The entire interval now fits inside 9.95–10.05 mm. What can Quill put on record?',
 'Second observation: 10.02–10.04 mm.',[['This bore only',()=>file(false)],['The whole assembly',()=>file(true)]],2)
}
function file(over){
 move('black-box','Reel / Black Box',over?'An entire assembly? From one hole?':'I saved both readings. And the ink.',
 over?'Scope corrected':'Bore 01 accepted',
 'Only this bore on S1 is supported. The first reading remains inconclusive. The shift record below keeps the original objection and your response.',
 (over?'Assembly claim refused. ':'')+'Accepted for S1, bore 01 only.',[['Swap in part S2',swap],['Replay',reset]])
 el('log').open=true
}
function swap(){document.querySelector('.label small:last-child').textContent='Part S2 · Bore 01'
 move('change-impact','Domino / Change Impact','Same drawing. Different lump of metal.','S2 needs evidence',
 'Both readings belong to S1. Neither transfers to S2. Keep the old decision on file and request a new inspection.',
 'S2 substituted. S1 observations stale for S2; no S2 verdict.',[['Replay',reset]])
}
function reset(){location.reload()}
start()
