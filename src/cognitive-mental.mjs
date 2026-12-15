// GP-13.9.2: bounded hypotheses from player observations only.
const add=(m,c,n)=>m.set(c,(m.get(c)||0)+n);
const id=p=>p.join(',');
const xyz=k=>k.split(',').map(Number);
const dirs=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
const shift=(p,d)=>p.map((x,i)=>x+d[i]);
const valid=k=>/^-?\d+,-?\d+,-?\d+$/.test(k);
const sig=s=>JSON.stringify(s.map(q=>[q.n,q.c]));
export function spatialMemory(){
 let epoch=-1,known=new Map(),historical=new Map(),views=new Set(),removed=new Set(),prev=null;
 return {
  update(o){
   if(epoch!==o.remaining){
    // After collection, previous visibility is stale. Only a vanished voxel
    // in the same unchanged view after a tick is a removal hypothesis,
    // not proof (visibility can change due to occlusion/sample rules).
    if(prev&&prev.camera===o.camera&&epoch>o.remaining){const now=new Set(o.visible.map(v=>v.id));for(const v of prev.visible)if(!now.has(v.id))removed.add(v.id);}
    known.clear();views.clear();epoch=o.remaining;
   }
   for(const v of o.visible)if(valid(v.id)){known.set(v.id,v.c);historical.set(v.id,v.c);removed.delete(v.id);}
   views.add(o.camera);prev={camera:o.camera,visible:o.visible.map(v=>({...v}))};
   return {known:new Map(known),historical:new Map(historical),possiblyRemoved:new Set(removed),views:views.size,remaining:o.remaining};
  }
 };
}
// Infer only enclosed candidate cells inside observed bounding box. A candidate
// is neither a proven voxel nor a proven color. Opposite observed neighbors
// support an interior hypothesis; never consult original model or hidden piles.
export function inferFrontier(memory,{maxCandidates=64}={}){
 const known=memory.known,points=[...memory.historical.keys()].filter(valid).map(xyz);
 if(!points.length)return [];
 const lo=[0,1,2].map(i=>Math.min(...points.map(p=>p[i]))),hi=[0,1,2].map(i=>Math.max(...points.map(p=>p[i])));
 const candidates=new Map();
 for(const [k,c] of known){const p=xyz(k);for(const d of dirs){const q=shift(p,d),j=id(q);
  if(known.has(j)||memory.possiblyRemoved.has(j)||q.some((x,i)=>x<lo[i]||x>hi[i]))continue;
  if(!candidates.has(j))candidates.set(j,{id:j,neighbors:[]});
  candidates.get(j).neighbors.push({id:k,c});
 }}
 const unseen=Math.max(0,memory.remaining-known.size);
 return [...candidates.values()].filter(x=>x.neighbors.length>=2).map(x=>{
  const p=xyz(x.id),opposed=[0,1,2].some(i=>known.has(id(shift(p,dirs[2*i])))&&known.has(id(shift(p,dirs[2*i+1]))));
  const support=x.neighbors.length+(opposed?2:0);
  return {...x,support};
 }).sort((a,b)=>b.support-a.support||a.id.localeCompare(b.id)).slice(0,Math.min(maxCandidates,unseen));
}
export function hypotheses(o,memory){
 const frontier=inferFrontier(memory),known=new Map(memory.known);
 const demand=new Map();for(const q of [...o.slots.filter(Boolean),...o.stacks.flat()])add(demand,q.c,q.n);
 for(const c of known.values())add(demand,c,-1);
 const colors=[...demand].filter(([,n])=>n>0).sort((a,b)=>b[1]-a[1]||a[0]-b[0]);
 // Three scenarios, not calibrated probabilities: no new cells, dominant
 // unsatisfied visible demand, alternative demand. Only color budgets inferred
 // from previews; hypothetical cells bounded by unseen count.
 const worlds=[{name:'none',cells:[]}];
 for(const offset of [0,1]){
  const budget=new Map(colors),cells=[];
  for(const f of frontier){const order=colors.slice(offset).concat(colors.slice(0,offset));const c=order.find(([c])=>(budget.get(c)||0)>0)?.[0];
   if(c===undefined)break;add(budget,c,-1);cells.push({...f,c});
  }
  worlds.push({name:offset?'alternative':'dominant',cells});
 }
 return worlds;
}
function roots(s){return s.stacks.map((q,i)=>({i,key:sig(q)})).filter(r=>s.stacks[r.i].length).sort((a,b)=>a.key.localeCompare(b.key));}
function copy(s){return {...s,known:new Map(s.known),slots:s.slots.map(q=>({...q})),stacks:s.stacks.map(q=>q.slice()),latent:s.latent.slice(),removed:new Set(s.removed)};}
function drain(s){
 // Relaxed observation model: collect known matching cells across sampled
 // views. A speculative cell can appear only after an observed neighbor
 // is removed. This is a possibility, not actual visibility simulation.
 let changed=true;
 while(changed){changed=false;
  for(const q of s.slots){if(q.n<=0)continue;for(const [k,c] of [...s.known].sort((a,b)=>a[0].localeCompare(b[0]))){if(q.n<=0)break;if(c!==q.c)continue;s.known.delete(k);s.removed.add(k);q.n--;s.collected++;changed=true;}}
  s.slots=s.slots.filter(q=>q.n>0);
  const keep=[];for(const f of s.latent){if(f.neighbors.some(v=>s.removed.has(v.id))){s.known.set(f.id,f.c);s.revealed++;changed=true;}else keep.push(f);}s.latent=keep;
 }
 return s;
}
function advance(s,i){if(s.slots.length>=s.limit||!s.stacks[i]?.length)return null;const x=copy(s);x.slots.push({...x.stacks[i].shift()});return drain(x);}
function value(s){
 const supply=new Map();for(const c of s.known.values())add(supply,c,1);
 const free=s.limit-s.slots.length,heads=s.stacks.filter(q=>q.length).map(q=>q[0]);
 const options=heads.filter(q=>(supply.get(q.c)||0)>=q.n).length;
 return (free===0?-160:0)+free*18+options*7+s.collected*.7-s.slots.reduce((n,q)=>n+q.n,0)*.4;
}
const stateKey=(s,d)=>JSON.stringify([d,[...s.known].sort(),s.slots.map(q=>[q.c,q.n]).sort(),s.stacks.map(sig).sort(),s.latent.map(f=>f.id).sort(),[...s.removed].sort(),s.collected]);
export function planMental(o,memory,{horizon=0,maxNodes=4096,random=()=>.5}={}){
 if(!Number.isInteger(horizon)||horizon<0||horizon>5||!Number.isInteger(maxNodes)||maxNodes<1)throw Error('Invalid budget');
 const worlds=hypotheses(o,memory),rs=roots({stacks:o.stacks}).filter(r=>o.legalStacks.includes(r.i));
 const budget=Math.floor(maxNodes/Math.max(1,rs.length*worlds.length));let nodes=0,hits=0,cuts=0,revealed=0;
 const candidates=[];
 for(const r of rs){const scenarios=[];
  for(const w of worlds){
   const s=drain({known:new Map(memory.known),slots:o.slots.filter(Boolean).map(q=>({...q})),stacks:o.stacks.map(q=>q.slice()),latent:w.cells.slice(),removed:new Set(),limit:o.activeSlots,collected:0,revealed:0});
   const x=advance(s,r.i);if(!x){scenarios.push({name:w.name,score:-1000,revealed:0});continue;}
   const memo=new Map();let count=0,cut=false;
   function visit(t,d){const k=stateKey(t,d);if(memo.has(k)){hits++;return memo.get(k);}const v=value(t);if(count>=budget){cut=true;return v;}count++;nodes++;let best=v;
    if(d>0)for(const j of roots(t)){const y=advance(t,j.i);if(y)best=Math.max(best,visit(y,d-1)-2);}
    if(!cut)memo.set(k,best);return best;
   }
   const score=value(x)*.5+visit(x,horizon)*.5;
   cuts+=Number(cut);revealed+=x.revealed;scenarios.push({name:w.name,score,revealed:x.revealed});
  }
  const scores=scenarios.map(x=>x.score),worst=Math.min(...scores),mean=scores.reduce((a,b)=>a+b,0)/scores.length;
  // Robust blend, not statistical expected value; never trust a hypothesis alone.
  candidates.push({...r,scenarios,score:.6*worst+.4*mean,spread:Math.max(...scores)-worst});
 }
 candidates.sort((a,b)=>b.score-a.score||a.key.localeCompare(b.key));
 const top=candidates[0],ties=top?candidates.filter(x=>x.score===top.score&&x.key===top.key):[];
 return {choice:ties.length?ties[Math.min(ties.length-1,Math.floor(random()*ties.length))].i:null,candidates,nodes,hits,cuts,revealed,frontier:worlds[1].cells.length,ambiguous:ties.length>1};
}
export function mentalAgent(horizon,{seed=1,maxNodes=4096,onDecision=null}={}){
 let r=seed>>>0;const random=()=>{r=(Math.imul(r,1664525)+1013904223)>>>0;return r/4294967296;};
 const memory=spatialMemory();let remaining=-1,signature='',visited=new Set();
 const stats={decisions:0,nodes:0,cacheHits:0,cuts:0,rotations:0,planningCalls:0,ambiguous:0,frontierTotal:0,hypotheticalReveals:0,scenarioDisagreement:0};
 const policy=o=>{
  if(o.status!=='playing')return null;
  const m=memory.update(o),s=JSON.stringify([o.slots,o.stacks]);
  if(remaining!==o.remaining||signature!==s){visited.clear();remaining=o.remaining;signature=s;}
  visited.add(o.camera);
  if(o.states.includes('collecting'))return {type:'tick'};
  // Scan all sampled views before selection to separate knowledge from guesses.
  for(let d=1;d<o.cameraCount;d++){const i=(o.camera+d)%o.cameraCount;if(!visited.has(i)){stats.rotations++;return {type:'rotate',camera:i};}}
  if(!o.legalStacks.length)return null;
  const p=planMental(o,m,{horizon,maxNodes,random});stats.planningCalls++;stats.nodes+=p.nodes;stats.cacheHits+=p.hits;stats.cuts+=p.cuts;stats.ambiguous+=Number(p.ambiguous);stats.frontierTotal+=p.frontier;stats.hypotheticalReveals+=p.revealed;stats.scenarioDisagreement+=Number(p.candidates.some(c=>c.spread>0));
  onDecision?.(structuredClone({observation:o,known:[...m.known],historical:[...m.historical],possiblyRemoved:[...m.possiblyRemoved],frontier:inferFrontier(m),worlds:hypotheses(o,m),plan:p}));
  if(p.choice===null)return null;stats.decisions++;return {type:'select',stack:p.choice};
 };policy.stats=()=>({...stats});return policy;
}
