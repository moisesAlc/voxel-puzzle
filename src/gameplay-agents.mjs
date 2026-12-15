// GP-13.6 — observation-only policies. Fresh instance per game.
import {simulateGame,replayCertificate} from './gameplay-simulator.mjs';
export function seededRandom(seed=1){
 if(!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff)throw Error('Invalid seed');
 let s=seed>>>0;return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};
}
const tick=()=>({type:'tick'});
const select=stack=>({type:'select',stack});
const rotate=camera=>({type:'rotate',camera});
const counts=o=>{const m=new Map();for(const v of o.visible)m.set(v.c,(m.get(v.c)||0)+1);return m;};
const activeDemand=o=>{const m=new Map();for(const s of o.slots)if(s)m.set(s.c,(m.get(s.c)||0)+s.n);return m;};
function options(o){
 const c=counts(o),d=activeDemand(o);
 return o.legalStacks.map(i=>{const q=o.stacks[i][0],available=Math.max(0,(c.get(q.c)||0)-(d.get(q.c)||0));return {i,q,available,ratio:Math.min(1,available/q.n)};});
}
export function randomAgent(seed=1){
 const random=seededRandom(seed);
 return o=>{
  if(o.status!=='playing')return null;
  const a=o.legalStacks.map(select);
  if(o.states.includes('collecting'))a.push(tick(),tick());
  for(let i=0;i<o.cameraCount;i++)if(i!==o.camera)a.push(rotate(i));
  // Choose action class first, so 60 camera options do not swamp selection.
  const groups=[a.filter(x=>x.type==='select'),a.filter(x=>x.type==='tick'),a.filter(x=>x.type==='rotate')].filter(x=>x.length);
  if(!groups.length)return null;
  const g=groups[Math.floor(random()*groups.length)];return g[Math.floor(random()*g.length)];
 };
}
export function greedyAgent(){
 let scanned=new Set(),remaining=-1;
 return o=>{
  if(o.status!=='playing')return null;
  if(o.remaining!==remaining){scanned.clear();remaining=o.remaining;}
  if(o.states.includes('collecting'))return tick();
  const candidates=options(o).sort((a,b)=>b.ratio-a.ratio||b.available-a.available||a.q.n-b.q.n||a.i-b.i);
  if(candidates[0]?.available>0)return select(candidates[0].i);
  scanned.add(o.camera);
  for(let d=1;d<o.cameraCount;d++){const i=(o.camera+d)%o.cameraCount;if(!scanned.has(i))return rotate(i);}
  if(candidates.length){scanned.clear();return select(candidates[0].i);}
  return null;
 };
}
// Bounded observation-memory heuristic. Does not simulate unseen moves or
// access actual hidden voxels. Remember only IDs seen since last collection;
// after occupancy changes, discard old visibility evidence conservatively.
export function strategicAgent(){
 let remaining=-1,seen=new Map(),visited=new Set(),lastSignature='';
 return o=>{
  if(o.status!=='playing')return null;
  const signature=JSON.stringify([o.slots,o.stacks]);
  if(o.remaining!==remaining){remaining=o.remaining;seen.clear();visited.clear();}
  if(signature!==lastSignature){visited.clear();lastSignature=signature;}
  seen.set(o.camera,o.visible.map(v=>({id:v.id,c:v.c})));visited.add(o.camera);
  if(o.states.includes('collecting'))return tick();
  const demand=activeDemand(o),union=new Map();
  for(const voxels of seen.values())for(const v of voxels)union.set(v.id,v.c);
  const totals=new Map();for(const c of union.values())totals.set(c,(totals.get(c)||0)+1);
  const free=o.slots.filter(s=>!s).length;
  const candidates=options(o).map(a=>{
    const known=Math.max(0,(totals.get(a.q.c)||0)-(demand.get(a.q.c)||0));
    const next=o.stacks[a.i][1],nextKnown=next?Math.max(0,(totals.get(next.c)||0)-(demand.get(next.c)||0)-(next.c===a.q.c?a.q.n:0)):0;
    const finish=known>=a.q.n;
    const score=(finish?100:0)+40*Math.min(1,known/a.q.n)+20*a.ratio+10*(next?Math.min(1,nextKnown/next.n):0)-5*(demand.has(a.q.c)?1:0)-a.q.n/20;
    return {...a,known,finish,score};
  }).sort((a,b)=>b.score-a.score||a.i-b.i);
  // Resume any already active collector using remembered observed views.
  const active=new Set(o.slots.filter(Boolean).map(s=>s.c));
  const useful=[...seen].filter(([i,vs])=>i!==o.camera&&!visited.has(i)&&vs.some(v=>active.has(v.c))).sort((a,b)=>a[0]-b[0]);
  if(useful.length)return rotate(useful[0][0]);
  // Reserve last free slot until a collector can plausibly finish.
  const best=candidates[0];
  if(best?.finish&&best.available>0)return select(best.i);
  if(free>1&&best?.available>0&&best.ratio>=.5)return select(best.i);
  for(let d=1;d<o.cameraCount;d++){const i=(o.camera+d)%o.cameraCount;if(!visited.has(i))return rotate(i);}
  // All sampled views explored; use best observed capacity, even if uncertain.
  // This is a heuristic, not a proof of future completion.
  if(best&&best.known>0&&(free>1||best.finish))return select(best.i);
  if(best&&free>1)return select(best.i);
  return null;
 };
}
export function createAgent(kind,{seed=1}={}){
 if(kind==='random')return randomAgent(seed);
 if(kind==='greedy')return greedyAgent();
 if(kind==='strategic')return strategicAgent();
 throw Error('Unknown observation-only agent');
}
export function runAgent(kind,model,stacks,{seed=1,certificate,...options}={}){
 if(kind==='reference'){
  const r=replayCertificate(model,stacks,certificate,{activeSlots:options.activeSlots});
  if(!r.ok)return {agent:kind,status:'invalid',reason:r.reason};
  return {agent:kind,...r.metrics,history:r.history};
 }
 // No model, full stacks, or certificate provided to policy factory.
 return {agent:kind,...simulateGame(model,stacks,createAgent(kind,{seed}),options)};
}
