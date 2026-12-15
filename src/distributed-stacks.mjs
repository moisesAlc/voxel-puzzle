// GP-13.8.4.4: experimental, bounded certificate-driven generator.
import {findSpatialWitness,verifySpatialWitness} from './spatial-solvability.mjs';
import {createSimulator,replayCertificate} from './gameplay-simulator.mjs';
import {makeSnapshot,restoreSnapshot} from './critical-decisions.mjs';
import {riskOrder} from './risk-search.mjs';
import {analyzeTemporal,replayEvidence} from './temporal-analysis.mjs';
import {seededRandom} from './gameplay-agents.mjs';
const phase=f=>f<1/3?'early':f<2/3?'middle':'late';
const dirs=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
const key=v=>v.slice(0,3).join(',');
export function temporalOpportunities(sim){
 const s=sim.snapshot(),o=sim.observe(),ids=new Set(s.voxels.map(key)),exposed=new Set(),visible=new Map(),demand=new Map();
 for(const v of s.voxels)if(dirs.some(d=>!ids.has(d.map((x,i)=>x+v[i]).join(','))))exposed.add(v[3]);
 for(const v of o.visible)visible.set(v.c,(visible.get(v.c)||0)+1);
 for(const q of o.slots)if(q)demand.set(q.c,(demand.get(q.c)||0)+q.n);
 const tops=o.legalStacks.map(stack=>({stack,...o.stacks[stack][0]})),competition=[];
 for(const a of tops)for(const b of tops)if(a.stack<b.stack&&a.c===b.c){
  const supply=Math.max(0,(visible.get(a.c)||0)-(demand.get(a.c)||0));
  if(a.n<=supply&&b.n<=supply&&a.n+b.n>supply)competition.push({a:a.stack,b:b.stack,color:a.c,supply,combined:a.n+b.n});
 }
 return {phase:phase(sim.summary().collectionFraction),fraction:sim.summary().collectionFraction,buried:[...new Set(s.voxels.map(v=>v[3]))].filter(c=>!exposed.has(c)),competition,freeSlots:o.slots.filter(q=>!q).length,waitingExposure:o.states.filter(x=>x==='waiting-exposure').length,tops};
}
function queueOf(q){
 const offsets=[0,0,0,0],queue=[];
 for(const a of q.certificate.actions)if(a.type==='select')queue.push({...q.stacks[a.stack][offsets[a.stack]++]});
 return queue;
}
// Reassign the certified chronological queue, preserving capacity multiset
// except explicit splits. Each phase window moves future buried demand onto
// three risky piles while the intervening enabling demand uses a safe pile.
export function distributeWindows(queue,windows,seed){
 const random=seededRandom(seed),stacks=[[],[],[],[]],solution=[],plans=[];
 const owner=new Map(),reserved=new Set();
 for(const w of windows){
  if(w.indices.length!==5||w.indices.some(i=>i<w.start||i>=queue.length)||new Set(w.indices).size!==5)throw Error('Invalid window');
  const end=Math.max(...w.indices);
  if(w.start<0||w.start>=queue.length||Array.from({length:end-w.start+1},(_,i)=>i+w.start).some(i=>reserved.has(i)))throw Error('Overlapping windows');
  const safe=Math.floor(random()*4),risk=[0,1,2,3].filter(i=>i!==safe),trap=[];
  for(let i=w.start;i<=end;i++){reserved.add(i);owner.set(i,safe);}
  w.indices.forEach((i,j)=>{const pile=risk[j%3];owner.set(i,pile);trap.push(pile);});
  plans.push({...w,end,safe,trap});
 }
 queue.forEach((q,i)=>{const p=owner.get(i)??Math.floor(random()*4);stacks[p].push({...q});solution.push(p);});
 return {stacks,solution,plans};
}
function optionsOf(q){return {cameras:q.certificate.cameras,minSamples:q.certificate.minSamples,activeSlots:5,maxActions:3000};}
function replay(sim,actions){for(const a of actions)if(!sim.step(a).ok)return false;return true;}
function checkpoints(model,q){
 const opts=optionsOf(q),sim=createSimulator(model,q.stacks,{...opts,cacheEnabled:true}),history=[],out=[];let index=0,camera=0;
 for(const a of q.certificate.actions){
  if(a.type==='select'){
   const s=sim.snapshot(),ids=new Set(s.voxels.map(key)),exposed=new Set();
   for(const v of s.voxels)if(dirs.some(d=>!ids.has(d.map((x,i)=>x+v[i]).join(','))))exposed.add(v[3]);
   out.push({index:index++,fraction:sim.summary().collectionFraction,buried:[...new Set(s.voxels.map(v=>v[3]))].filter(c=>!exposed.has(c)),prefix:history.slice()});
   const step={type:'select',stack:a.stack};if(!sim.step(step).ok)throw Error('Bad certificate selection');history.push(step);
  }else{
   if(camera!==a.camera){const step={type:'rotate',camera:a.camera};if(!sim.step(step).ok)throw Error('Bad certificate rotation');history.push(step);camera=a.camera;}
   const step={type:'tick'},r=sim.step(step);if(!r.ok||r.launches.length!==1||r.launches[0].voxel!==a.voxel||r.launches[0].slot!==a.slot)throw Error('Bad certificate collection');history.push(step);
  }
 }
 if(sim.summary().status!=='won')throw Error('Bad certificate terminal');
 return {out,history};
}
// Split large batches deterministically before detecting windows. This
// increases available risk tokens without changing total color demand.
function splitQueue(queue,limit){return queue.flatMap(q=>{const a=[];for(let n=q.n;n>0;n-=limit)a.push({c:q.c,n:Math.min(n,limit)});return a;});}
export function verifyDistributedTrap(model,q,t){
 try{
  const snap=makeSnapshot(model,q.stacks,optionsOf(q),t.prefix);
  if(phase(snap.summary.collectionFraction)!==t.phase||snap.summary.status!=='playing')return false;
  const sim=restoreSnapshot(snap),o=sim.observe();
  if(!t.loss.length||!t.win.length||t.loss[0].type!=='select'||t.win[0].type!=='select'||t.loss[0].stack===t.win[0].stack||!o.legalStacks.includes(t.loss[0].stack)||!o.legalStacks.includes(t.win[0].stack))return false;
  const bad=replayEvidence(snap,t.loss),good=replayEvidence(snap,t.win);
  return bad.ok&&bad.status==='blocked'&&good.ok&&good.status==='won';
 }catch{return false;}
}
export function generateDistributedStacks(model,baseline,{seed=1,maxChecks=20000,maxCandidates=12}={}){
 if(!Number.isSafeInteger(maxCandidates)||maxCandidates<1)throw Error('Invalid candidate budget');
 const fail=(reason,attempts=[])=>({ok:false,status:'unproven',reason,attempts});
 if(!baseline?.ok||!verifySpatialWitness(model,baseline.stacks,baseline.certificate).ok)return fail('Baseline certificate required');
 const attempts=[];let best=null;
 // Try deterministic capacity limits and window placements. No geometry
 // changes; rejection remains explicit if no complete panel is found.
 for(let attempt=0;attempt<maxCandidates;attempt++){
  const limit=[5,3,2,1][attempt%4],queue=splitQueue(queueOf(baseline),limit);
  const linear=queue.map((_,i)=>i%4),cols=[[],[],[],[]];queue.forEach((q,i)=>cols[i%4].push(q));
  const proof=findSpatialWitness(model,cols,linear,{...optionsOf(baseline),maxChecks});
  if(!proof.ok){attempts.push({attempt,reason:'Split queue unproven'});continue;}
  const cp=checkpoints(model,{stacks:cols,certificate:proof.certificate}),windows=[];let previous=-1;
  for(const target of ['early','middle','late']){
   const candidates=cp.out.filter(c=>c.index>previous&&phase(c.fraction)===target&&c.buried.length).map(c=>{
    const indices=queue.map((q,i)=>i>=c.index&&c.buried.includes(q.c)?i:-1).filter(i=>i>=0).slice(0,5);
    return {...c,indices,end:indices.at(-1)??Infinity};
   }).filter(c=>c.indices.length===5&&c.indices[0]>c.index).sort((a,b)=>a.end-b.end||a.index-b.index);
   if(candidates.length){const c=candidates[Math.floor(attempt/4)%candidates.length];windows.push({start:c.index,indices:c.indices,phase:target});previous=c.end;}
  }
  if(!windows.length){attempts.push({attempt,reason:'No buried demand windows'});continue;}
  const d=distributeWindows(queue,windows,seed+attempt),p=findSpatialWitness(model,d.stacks,d.solution,{...optionsOf(baseline),maxChecks});
  if(!p.ok||!verifySpatialWitness(model,d.stacks,p.certificate).ok){attempts.push({attempt,reason:'Rearrangement unproven'});continue;}
  const q={...d,certificate:p.certificate},path=checkpoints(model,q),traps=[];
  for(const plan of d.plans){
   const c=path.out[plan.start],snap=makeSnapshot(model,q.stacks,optionsOf(q),c.prefix),sim=restoreSnapshot(snap),opportunity=temporalOpportunities(sim);
   const loss=plan.trap.map(stack=>({type:'select',stack})),win=path.history.slice(c.prefix.length);
   const t={phase:phase(c.fraction),fraction:c.fraction,prefix:c.prefix,loss,win,opportunity,mechanism:'space-reservation',plan};
   if(verifyDistributedTrap(model,q,t))traps.push(t);
  }
  attempts.push({attempt,limit,phases:traps.map(t=>t.phase)});
  if(!best||traps.length>best.traps.length)best={...q,traps};
  if(new Set(traps.map(t=>t.phase)).size===3)break;
 }
 if(!best)return fail('No certified rearrangement',attempts);
 // Analyze the certified anchors separately from natural agent samples.
 // Mixed search may discover productive delayed losses and competition.
 const contrasts=[],anchors=[];
 for(const t of best.traps){
  const snap=makeSnapshot(model,best.stacks,optionsOf(best),t.prefix),decision=analyzeTemporal(snap,{seed});
  anchors.push({phase:t.phase,decision});
  if(decision.strategicContrast)contrasts.push(t.phase);
 }
 const phases=[...new Set(best.traps.map(t=>t.phase))],accepted=phases.length===3&&contrasts.length>0;
 return {...best,ok:accepted,status:accepted?'proven':'unproven',reason:accepted?null:'Missing phase trap or observed strategic contrast',attempts,phases,contrasts,anchors};
}
