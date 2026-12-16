// GP-13.9.2c: independent experimental factorial policy; production controls unchanged.
import {spatialMemory,planMental} from './cognitive-mental.mjs';
import {inferPaths,planDeductive} from './cognitive-deductive.mjs';
import {previewState,previewSelect} from './cognitive-agents.mjs';
import {VISIBLE_DEPTH} from './four-stacks.mjs';
export const FACTORS=['conservation','tails','risk','information','memory','exploration'];
export const configs=()=>Array.from({length:64},(_,mask)=>({mask,...Object.fromEntries(FACTORS.map((k,i)=>[k,Boolean(mask&(1<<i))]))}));
const sig=q=>JSON.stringify(q.map(x=>[x.n,x.c]));
// Conservation off: no quantity deduction. Tail-only hypothesis uses full
// previews as possible targets without claiming any collector is required.
// Tails off: all nonempty piles are possible targets, even if short; this
// deliberately removes the exclusion inference, not the visible preview.
export function ablationPlan(o,m,c,{horizon=0,maxNodes=4096,random=()=>.5}={}){
 const audit=inferPaths(o,m.known);
 const mental=planMental(o,m,{horizon,maxNodes,random:()=>.5});
 if(c.mask===63&&FACTORS.every(k=>c[k]))return {...planDeductive(o,m,{horizon,maxNodes,random}),targets:audit.inference.tails};
 const root=previewState(o,[...m.known].map(([id,c])=>({id,c})));
 const targets=c.tails?o.stacks.flatMap((q,i)=>q.length===VISIBLE_DEPTH?[i]:[]):o.stacks.flatMap((q,i)=>q.length?[i]:[]);
 const requirements=c.conservation?(audit.inference.consistent?audit.inference.requirements:[]):[];
 const active=c.conservation?requirements.length>0:targets.length>0;
 const count=c.conservation?requirements.length:1;
 // Use the same frozen-supply traversal calculation for every candidate.
 function reachable(s,i){let x=s;while(x.stacks[i].length){if(x.slots.length>=x.limit)return false;x=previewSelect(x,i);}return x.slots.length<x.limit;}
 const before=targets.filter(i=>reachable(root,i));
 const candidates=mental.candidates.map(x=>{
  const next=previewSelect(root,x.i);
  const after=next?targets.filter(i=>reachable(next,i)):[];
  const lost=before.filter(i=>!after.includes(i)).length;
  const forced=targets.length===1&&before.length===1&&after.length===0?count:0;
  const allLost=before.length>0&&after.length===0?count:0;
  const progress=targets.length===1&&targets[0]===x.i?count:0;
  const risk=active&&c.risk?1000*forced+500*allLost+25*lost:0;
  const information=active&&c.information?12*progress:0;
  return {...x,baseScore:x.score,risk,information,score:x.score-risk+information};
 }).sort((a,b)=>b.score-a.score||a.key.localeCompare(b.key));
 const best=candidates[0],ties=best?candidates.filter(x=>x.score===best.score&&x.key===best.key):[];
 return {...mental,candidates,choice:ties.length?ties[Math.min(ties.length-1,Math.floor(random()*ties.length))].i:null,active,targets};
}
export function ablationAgent(horizon,c,{seed=1,maxNodes=4096}={}){
 let r=seed>>>0;const random=()=>{r=(Math.imul(r,1664525)+1013904223)>>>0;return r/4294967296;};
 const memory=spatialMemory();let remaining=-1,signature='',visited=new Set();
 const stats={decisions:0,nodes:0,cacheHits:0,cuts:0,rotations:0,active:0,riskChanges:0,infoChanges:0};
 const policy=o=>{
  if(o.status!=='playing')return null;
  const full=memory.update(o),m=c.memory?full:{known:new Map(o.visible.map(v=>[v.id,v.c])),historical:new Map(o.visible.map(v=>[v.id,v.c])),possiblyRemoved:new Set(),views:1,remaining:o.remaining};
  const s=JSON.stringify([o.slots,o.stacks]);if(remaining!==o.remaining||signature!==s){visited.clear();remaining=o.remaining;signature=s;}
  visited.add(o.camera);if(o.states.includes('collecting'))return {type:'tick'};
  // Off means reactive scan only when no currently collectible legal head
  // or no legal move; not disabling camera rotation required by gameplay.
  const supply=new Set(m.known.values()),positive=o.legalStacks.some(i=>supply.has(o.stacks[i][0].c));
  if(c.exploration||!positive||!o.legalStacks.length)for(let d=1;d<o.cameraCount;d++){const i=(o.camera+d)%o.cameraCount;if(!visited.has(i)){stats.rotations++;return {type:'rotate',camera:i};}}
  if(!o.legalStacks.length)return null;
  const p=ablationPlan(o,m,c,{horizon,maxNodes,random});stats.nodes+=p.nodes;stats.cacheHits+=p.hits;stats.cuts+=p.cuts;stats.active+=Number(p.active);
  const a=p.candidates.find(x=>x.i===p.choice),base=p.candidates.slice().sort((a,b)=>b.baseScore-a.baseScore||a.key.localeCompare(b.key))[0];
  if(a&&base){stats.riskChanges+=Number(a.risk<base.risk);stats.infoChanges+=Number(a.information>base.information);}
  if(p.choice===null)return null;stats.decisions++;return {type:'select',stack:p.choice};
 };policy.stats=()=>({...stats});return policy;
}
