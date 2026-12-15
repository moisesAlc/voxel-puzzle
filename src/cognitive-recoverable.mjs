// GP-13.9.1a. Observation-only alternative; original agents unchanged.
import {previewState,previewSelect,observedSupply} from './cognitive-agents.mjs';
const sig=s=>JSON.stringify(s.map(q=>[q.n,q.c]));
const sorted=s=>s.stacks.map((q,i)=>({i,key:sig(q)})).filter(x=>s.stacks[x.i].length).sort((a,b)=>a.key.localeCompare(b.key));
const key=(s,d)=>JSON.stringify([d,[...s.supply].sort((a,b)=>a[0]-b[0]),s.slots.map(q=>[q.c,q.n]).sort(),s.stacks.map(sig).sort(),s.unknown,s.collectedTotal]);
function assess(s,unseen){
 const free=s.limit-s.slots.length;
 const heads=s.stacks.filter(x=>x.length).map(x=>x[0]);
 const affordable=heads.filter(q=>(s.supply.get(q.c)||0)>=q.n).length;
 const positive=heads.filter(q=>(s.supply.get(q.c)||0)>0).length;
 const demand=s.slots.reduce((a,q)=>a+q.n,0);
 // No claim of irreversible failure from a partial view.
 const uncertainty=unseen>0||s.unknown>0;
 const saturated=free===0;
 return {score:(saturated?(uncertainty?-180:-300):0)+free*18+affordable*8+positive*3-Math.min(demand,100)*.5+s.collectedTotal*.35,
  saturated,uncertainty,free,affordable,positive};
}
export function planRecoverable(o,{horizon=0,seen=[],maxNodes=4096,random=()=>.5}={}){
 if(!Number.isInteger(horizon)||horizon<0||horizon>5||!Number.isInteger(maxNodes)||maxNodes<1)throw Error('Invalid budget');
 const root={...previewState(o,seen),collectedTotal:0};
 const known=[...observedSupply(o,seen).values()].reduce((a,b)=>a+b,0),unseen=Math.max(0,o.remaining-known);
 const roots=sorted(root).filter(x=>o.legalStacks.includes(x.i)),candidates=[];
 const budget=Math.floor(maxNodes/Math.max(1,roots.length));let nodes=0,hits=0,cuts=0;
 function advance(s,i){const x=previewSelect(s,i);return x?{...x,collectedTotal:s.collectedTotal+x.collected}:null;}
 for(const r of roots){
  const x=advance(root,r.i);if(!x)continue;
  const memo=new Map();let count=0,cut=false;
  function visit(s,d){
   const k=key(s,d);if(memo.has(k)){hits++;return memo.get(k);}
   const v=assess(s,unseen);if(count>=budget){cut=true;return v.score;}
   nodes++;count++;let best=v.score;
   // Option to stop the forecast and observe again. No guessed hidden supply.
   if(d>0&&!v.saturated)for(const t of sorted(s)){const y=advance(s,t.i);if(y)best=Math.max(best,visit(y,d-1)-2);}
   if(!cut)memo.set(k,best);return best;
  }
  const immediate=assess(x,unseen);
  // Current commitment has priority; speculative future cannot erase saturation.
  const score=immediate.score+0.35*visit(x,horizon);
  cuts+=Number(cut);candidates.push({i:r.i,key:r.key,score,...immediate,score,nodes:count});
 }
 candidates.sort((a,b)=>b.score-a.score||a.key.localeCompare(b.key));
 const best=candidates[0],ties=best?candidates.filter(c=>c.score===best.score&&c.key===best.key):[];
 // Identical visible previews are indistinguishable; sample uniformly, never
 // pretend that a semantic distinction can be inferred from hidden contents.
 const choice=ties.length?ties[Math.min(ties.length-1,Math.floor(random()*ties.length))].i:null;
 return {choice,candidates,nodes,hits,cuts,unseen,tieCount:ties.length};
}
export function recoverableAgent(horizon,{seed=1,maxNodes=4096,onDecision=null}={}){
 let state=seed>>>0;const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
 let remaining=-1,signature='',seen=new Map(),visited=new Set();
 const stats={decisions:0,nodes:0,cacheHits:0,cuts:0,rotations:0,planningCalls:0,ambiguous:0,unknownDecisions:0,fullRisk:0};
 const policy=o=>{
  if(o.status!=='playing')return null;
  const sigNow=JSON.stringify([o.slots,o.stacks]);
  if(o.remaining!==remaining){remaining=o.remaining;seen.clear();visited.clear();}
  if(signature!==sigNow){signature=sigNow;visited.clear();}
  for(const v of o.visible)seen.set(v.id,v);visited.add(o.camera);
  if(o.states.includes('collecting'))return {type:'tick'};
  const scan=()=>{for(let d=1;d<o.cameraCount;d++){const i=(o.camera+d)%o.cameraCount;if(!visited.has(i)){stats.rotations++;return {type:'rotate',camera:i};}}return null;};
  const root=previewState(o,[...seen.values()]);
  const positive=o.legalStacks.some(i=>(root.supply.get(o.stacks[i][0].c)||0)>0);
  const activeVisible=o.slots.some(q=>q&&[...seen.values()].some(v=>v.c===q.c));
  if(!positive||activeVisible||root.slots.length>=root.limit-1){const a=scan();if(a)return a;}
  if(!o.legalStacks.length)return scan();
  const r=planRecoverable(o,{horizon,seen:[...seen.values()],maxNodes,random});
  stats.planningCalls++;stats.nodes+=r.nodes;stats.cacheHits+=r.hits;stats.cuts+=r.cuts;stats.ambiguous+=Number(r.tieCount>1);stats.unknownDecisions+=Number(r.unseen>0);
  onDecision?.(structuredClone({observation:o,seen:[...seen.values()],plan:r}));
  if(r.choice===null)return scan();
  stats.fullRisk+=Number(r.candidates.find(c=>c.i===r.choice).saturated);stats.decisions++;
  return {type:'select',stack:r.choice};
 };policy.stats=()=>({...stats});return policy;
}
