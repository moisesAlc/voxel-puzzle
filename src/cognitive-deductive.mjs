// GP-13.9.2b. Observation-only conservation and unlocking paths.
import {spatialMemory,planMental} from './cognitive-mental.mjs';
import {previewState,previewSelect} from './cognitive-agents.mjs';
import {VISIBLE_DEPTH} from './four-stacks.mjs';
const add=(m,c,n)=>m.set(c,(m.get(c)||0)+n);
const sum=m=>[...m.values()].reduce((a,b)=>a+b,0);
const signature=q=>JSON.stringify(q.map(x=>[x.n,x.c]));
export function inferDemand(o,known){
 const supply=new Map(),demand=new Map();
 for(const c of known.values())add(supply,c,1);
 for(const q of [...o.slots.filter(Boolean),...o.stacks.flat()])add(demand,q.c,q.n);
 const hiddenTotal=o.remaining-sum(demand),unseen=o.remaining-known.size;
 const tails=o.stacks.flatMap((q,i)=>q.length===VISIBLE_DEPTH?[i]:[]);
 const colors=[...new Set([...supply.keys(),...demand.keys()])].sort((a,b)=>a-b);
 const bounds=colors.map(c=>({c,observed:supply.get(c)||0,knownDemand:demand.get(c)||0,
  lower:Math.max(0,(supply.get(c)||0)-(demand.get(c)||0)),
  upper:Math.min(hiddenTotal,Math.max(0,(supply.get(c)||0)+unseen-(demand.get(c)||0)))}));
 const consistent=hiddenTotal>=0&&unseen>=0&&sum(new Map(bounds.map(b=>[b.c,b.lower])))<=hiddenTotal&&(!hiddenTotal||tails.length>0);
 // Unknown colors can consume residual capacity. Never assume known colors exhaustive.
 const residual=hiddenTotal-bounds.reduce((n,b)=>n+b.lower,0);
 for(const b of bounds)b.upper=Math.min(b.upper,b.lower+residual);
 return {consistent,hiddenTotal,unseen,tails,bounds,residual,
  requirements:consistent?bounds.filter(b=>b.lower>0).map(b=>({...b,possiblePiles:tails.slice(),forcedPile:tails.length===1?tails[0]:null})):[]};
}
// Current visible supply only, no speculative exposure. Estimate peak slots
// needed to traverse a visible prefix AND activate a hypothetical next collector.
// Null means no such path in this frozen-supply abstraction, not actual defeat.
export function unlockingCost(state,pile){
 let s={...state,slots:state.slots.map(q=>({...q})),stacks:state.stacks.map(q=>q.slice()),supply:new Map(state.supply)};
 let peak=s.slots.length,steps=0;
 while(s.stacks[pile].length){
  if(s.slots.length>=s.limit)return {reachable:false,peak,steps,needed:s.slots.length+1};
  peak=Math.max(peak,s.slots.length+1);s=previewSelect(s,pile);steps++;
 }
 const needed=s.slots.length+1;
 return {reachable:needed<=s.limit,peak:Math.max(peak,needed),steps,needed};
}
export function inferPaths(o,known){
 const inference=inferDemand(o,known),seen=[...known].map(([id,c])=>({id,c})),root=previewState(o,seen);
 const paths=inference.tails.map(pile=>({pile,...unlockingCost(root,pile)}));
 const alternatives=o.legalStacks.map(i=>{
  const next=previewSelect(root,i);if(!next)return null;
  const after=paths.map(p=>({pile:p.pile,...unlockingCost(next,p.pile)}));
  // Distinct possible locations remain alternatives, not simultaneous facts.
  const requirements=inference.requirements.map(r=>({c:r.c,lower:r.lower,forcedPile:r.forcedPile,
   paths:after.filter(p=>r.possiblePiles.includes(p.pile))}));
  const lost=paths.filter(p=>p.reachable&&!after.find(a=>a.pile===p.pile).reachable).length;
  const forcedLost=requirements.filter(r=>r.forcedPile!==null&&paths.find(p=>p.pile===r.forcedPile)?.reachable&&!r.paths[0].reachable).length;
  const allLost=requirements.filter(r=>r.paths.length&&r.paths.every(p=>!p.reachable)&&paths.some(p=>p.reachable)).length;
  const progress=requirements.reduce((n,r)=>n+(r.forcedPile===i?1:0),0);
  return {i,after,requirements,lost,forcedLost,allLost,progress};
 }).filter(Boolean);
 return {inference,paths,alternatives};
}
export function planDeductive(o,m,{horizon=0,maxNodes=4096,random=()=>.5}={}){
 const audit=inferPaths(o,m.known),mental=planMental(o,m,{horizon,maxNodes,random:()=>.5});
 // Guard only when a positive lower bound proves missing demand. No bonus for
 // a long pile alone; if all visible demand is covered use unchanged scores.
 const active=audit.inference.consistent&&audit.inference.requirements.length>0;
 const candidates=mental.candidates.map(c=>{
  const a=audit.alternatives.find(x=>x.i===c.i);
  // A lost route is a risk under frozen known supply, not a proof of defeat.
  const risk=active&&a?1000*a.forcedLost+500*a.allLost+25*a.lost:0;
  const information=active&&a?12*a.progress:0;
  return {...c,baseScore:c.score,risk,information,score:c.score-risk+information,path:a};
 }).sort((a,b)=>b.score-a.score||a.key.localeCompare(b.key));
 const best=candidates[0],ties=best?candidates.filter(c=>c.score===best.score&&c.key===best.key):[];
 return {...mental,choice:ties.length?ties[Math.min(ties.length-1,Math.floor(random()*ties.length))].i:null,candidates,audit,active};
}
export function deductiveAgent(horizon,{seed=1,maxNodes=4096,onDecision=null}={}){
 let r=seed>>>0;const random=()=>{r=(Math.imul(r,1664525)+1013904223)>>>0;return r/4294967296;};
 const memory=spatialMemory();let remaining=-1,signatureNow='',visited=new Set();
 const stats={decisions:0,nodes:0,cacheHits:0,cuts:0,rotations:0,deductions:0,forced:0,ambiguous:0,protected:0,missingCapacity:0};
 const policy=o=>{
  if(o.status!=='playing')return null;
  const m=memory.update(o),s=JSON.stringify([o.slots,o.stacks]);
  if(remaining!==o.remaining||signatureNow!==s){visited.clear();remaining=o.remaining;signatureNow=s;}
  visited.add(o.camera);if(o.states.includes('collecting'))return {type:'tick'};
  for(let d=1;d<o.cameraCount;d++){const i=(o.camera+d)%o.cameraCount;if(!visited.has(i)){stats.rotations++;return {type:'rotate',camera:i};}}
  if(!o.legalStacks.length)return null;
  const p=planDeductive(o,m,{horizon,maxNodes,random});stats.nodes+=p.nodes;stats.cacheHits+=p.hits;stats.cuts+=p.cuts;
  if(p.active){stats.deductions++;stats.forced+=Number(p.audit.inference.requirements.some(r=>r.forcedPile!==null));stats.ambiguous+=Number(p.audit.inference.requirements.some(r=>r.forcedPile===null));stats.missingCapacity+=p.audit.inference.requirements.reduce((n,r)=>n+r.lower,0);}
  const base=p.candidates.slice().sort((a,b)=>b.baseScore-a.baseScore||a.key.localeCompare(b.key))[0];
  if(p.choice!==null&&base&&p.candidates.find(c=>c.i===p.choice).risk<base.risk)stats.protected++;
  onDecision?.(structuredClone({observation:o,known:[...m.known],plan:p}));
  if(p.choice===null)return null;stats.decisions++;return {type:'select',stack:p.choice};
 };policy.stats=()=>({...stats});return policy;
}
