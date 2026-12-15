// GP-13.8.4.4.2: inverse deadlock targets, experimental only.
import {createSimulator,replayCertificate} from './gameplay-simulator.mjs';
import {findSpatialWitness,verifySpatialWitness,orbitCameras} from './spatial-solvability.mjs';
import {makeSnapshot,restoreSnapshot} from './critical-decisions.mjs';
import {replayEvidence,analyzeTemporal} from './temporal-analysis.mjs';
import {verifyDistributedTrap,generateDistributedStacks} from './distributed-stacks.mjs';
import {distributeQueue} from './four-stacks.mjs';
import {capacitySignature} from './scarcity-stacks.mjs';
const phase=f=>f<1/3?'early':f<2/3?'middle':'late';
const dirs=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
const key=v=>v.slice(0,3).join(',');
const opts=q=>({cameras:q.certificate.cameras,minSamples:q.certificate.minSamples,activeSlots:5,maxActions:3000});
export function dependencyGraph(voxels,collectors=[]){
 const grid=new Map(voxels.map(v=>[key(v),v])),nodes=[],edges=[],exposed={},total={};
 for(const v of voxels){
  total[v[3]]=(total[v[3]]??0)+1;
  const neighbors=dirs.map(d=>grid.get(d.map((x,i)=>x+v[i]).join(',')));
  if(neighbors.some(n=>!n))exposed[v[3]]=(exposed[v[3]]??0)+1;
  else for(const n of neighbors)edges.push({from:key(n),to:key(v),kind:'face-exposure'});
  nodes.push({id:key(v),color:v[3],exposed:neighbors.some(n=>!n)});
 }
 const slots=collectors.map((q,i)=>({id:i,color:q.c,demand:q.n,exposed:exposed[q.c]??0,waitsForExposure:!(exposed[q.c]??0)}));
 return {nodes,edges,slots,total,exposed,fullWaiting:slots.length===5&&slots.every(s=>s.waitsForExposure)};
}
export function inspectDeadlock(sim){
 const s=sim.snapshot(),o=sim.observe(),graph=dependencyGraph(s.voxels,s.slots.filter(Boolean));
 return {status:o.status,occupied:o.slots.filter(Boolean).length,allWaiting:o.states.every(x=>x==='waiting-exposure'),graph,proven:o.status==='blocked'&&graph.fullWaiting&&o.slots.every(Boolean)};
}
function play(sim,path){for(const a of path)if(!sim.step(a).ok)return false;return true;}
export function certifyInverse(model,q,prefix,loss,win){
 const snapshot=makeSnapshot(model,q.stacks,opts(q),prefix),root=restoreSnapshot(snapshot);
 const t={phase:phase(snapshot.summary.collectionFraction),fraction:snapshot.summary.collectionFraction,prefix,loss,win};
 if(!verifyDistributedTrap(model,q,t))return null;
 const terminal=root.fork();if(!play(terminal,loss))return null;
 const blocked=inspectDeadlock(terminal);if(!blocked.proven)return null;
 const o=root.observe(),counts={},demand={};
 for(const v of o.visible)counts[v.c]=(counts[v.c]??0)+1;
 for(const c of o.slots)if(c)demand[c.c]=(demand[c.c]??0)+c.n;
 const fillable=a=>{const c=o.stacks[a.stack][0];return (counts[c.c]??0)-(demand[c.c]??0)>=c.n;};
 const evidence=replayEvidence(snapshot,loss),strategic=fillable(loss[0])&&fillable(win[0])&&evidence.selectionAfterCollection;
 return {...t,blocked,evidence,strategic};
}
// Construct a known deadlock backwards: five unit demands of a color
// enclosed by a shell, with an independent visible decoy and enabling pile.
export function minimalInverseFixture(){
 const voxels=[];
 for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-3;z<=3;z++)voxels.push([x,y,z,x===0&&y===0&&Math.abs(z)<=2?1:0]);
 voxels.push([2,0,3,2]);
 const model={colors:['a','b','c'],voxels},stacks=[[{c:0,n:1},{c:0,n:20},{c:0,n:20},{c:0,n:17}],Array.from({length:3},()=>({c:1,n:1})),Array.from({length:2},()=>({c:1,n:1})),[{c:2,n:1}]];
 const solution=[0,0,0,0,1,1,1,2,2,3],cameras=orbitCameras(model);
 const p=findSpatialWitness(model,stacks,solution,{cameras,maxChecks:20000});if(!p.ok)throw Error('Minimal fixture: '+p.reason);
 const q={stacks,solution,certificate:p.certificate},r=replayCertificate(model,stacks,p.certificate);if(!r.ok)throw Error('Minimal winner failed');
 const win=r.history.map(x=>x.action),loss=[{type:'select',stack:3},{type:'tick'},...([1,1,1,2,2].map(stack=>({type:'select',stack})))];
 const trap=certifyInverse(model,q,[],loss,win);if(!trap?.strategic)throw Error('Minimal strategic fixture not certified');
 return {model,...q,trap};
}
function queueOf(q){const offsets=[0,0,0,0];return q.certificate.actions.filter(a=>a.type==='select').map(a=>({...q.stacks[a.stack][offsets[a.stack]++]}));}
function split(queue,limit){return queue.flatMap(q=>Array.from({length:Math.ceil(q.n/limit)},(_,i)=>({c:q.c,n:Math.min(limit,q.n-i*limit)})));}
function targets(model,q,queue,maxWindow){
 const grid=new Map(model.voxels.map(v=>[key(v),v])),out=[],rejected=[];let i=0;
 for(const a of q.certificate.actions){
  if(a.type==='collect'){grid.delete(a.voxel);continue;}
  const fraction=1-grid.size/model.voxels.length,g=dependencyGraph([...grid.values()]);
  const indices=[];for(let j=i+1;j<Math.min(queue.length,i+maxWindow);j++)if(!(g.exposed[queue[j].c]??0))indices.push(j);
  if(indices.length>=5)out.push({start:i,end:indices[4],indices:indices.slice(0,5),phase:phase(fraction),fraction});
  else rejected.push({index:i,phase:phase(fraction),reason:'fewer-than-five-fully-waiting-tokens',available:indices.length});
  i++;
 }
 return {out,rejected};
}
export function inverseWindows(queue,windows){
 const owner=queue.map((_,i)=>i%4),plans=[];
 for(const w of windows){
  if(w.indices.length!==5||w.indices.some(i=>i<=w.start||i>w.end)||new Set(w.indices).size!==5)throw Error('Invalid target');
  for(let i=w.start;i<=w.end;i++)owner[i]=0;
  const risk=[1,2,3,1,2];w.indices.forEach((i,j)=>owner[i]=risk[j]);
  plans.push({...w,risk});
 }
 const stacks=[[],[],[],[]];queue.forEach((q,i)=>stacks[owner[i]].push({...q}));
 return {stacks,solution:owner,plans};
}
function chooseTargets(out,rank){
 const chosen=[];for(const p of ['late','middle','early']){
  const a=out.filter(w=>w.phase===p&&!chosen.some(x=>w.start<=x.end&&x.start<=w.end)).sort((a,b)=>(a.end-a.start)-(b.end-b.start)||a.start-b.start);
  if(a.length)chosen.push(a[rank%a.length]);
 }return chosen.sort((a,b)=>a.start-b.start);
}
function evaluate(model,q){
 const r=replayCertificate(model,q.stacks,q.certificate);if(!r.ok)throw Error('Winning replay failed');
 const history=r.history.map(x=>x.action),positions=history.flatMap((a,i)=>a.type==='select'?[i]:[]),traps=[],rejected=[];
 for(const w of q.plans){
  const pos=positions[w.start],prefix=history.slice(0,pos),win=history.slice(pos),loss=w.risk.map(stack=>({type:'select',stack}));
  const t=certifyInverse(model,q,prefix,loss,win);
  if(t)traps.push(t);else rejected.push({phase:w.phase,start:w.start,reason:'target-not-realized-in-replay'});
 }
 return {...q,traps,rejected};
}
export function generateInverseStacks(model,baseline,{seed=1,maxCandidates=6,maxWindow=48,maxChecks=20000}={}){
 if(!Number.isSafeInteger(maxCandidates)||maxCandidates<1||!Number.isSafeInteger(maxWindow)||maxWindow<6)throw Error('Invalid limits');
 if(!baseline?.ok||!verifySpatialWitness(model,baseline.stacks,baseline.certificate).ok)return {ok:false,reason:'Baseline certificate required',attempts:[]};
 // Preserve the previously certified early trap as an explicit fallback.
 const old=generateDistributedStacks(model,baseline,{seed,maxCandidates:12});
 const preserved=old.certificate?old.traps.map(t=>certifyInverse(model,old,t.prefix,t.loss,t.win)).filter(Boolean):[];
 const attempts=[],prepared=new Map();let best=null;
 for(let attempt=0;attempt<maxCandidates;attempt++){
  const limit=[5,3,1][attempt%3];
  if(!prepared.has(limit)){
   const queue=split(queueOf(baseline),limit),linear=distributeQueue(queue,seed),p=findSpatialWitness(model,linear.stacks,linear.solution,{...opts(baseline),maxChecks});
   prepared.set(limit,p.ok?{queue,...targets(model,{...linear,certificate:p.certificate},queue,maxWindow)}:{reason:p.reason});
  }
  const data=prepared.get(limit);if(!data.queue){attempts.push({attempt,limit,reason:data.reason});continue;}
  const windows=chooseTargets(data.out,Math.floor(attempt/3)),diagnostics={targets:data.out,rejected:data.rejected,windows};
  if(!windows.length){attempts.push({attempt,limit,diagnostics,reason:'no-target'});continue;}
  const d=inverseWindows(data.queue,windows),p=findSpatialWitness(model,d.stacks,d.solution,{...opts(baseline),maxChecks});
  if(!p.ok){attempts.push({attempt,limit,diagnostics,reason:p.reason});continue;}
  const c=evaluate(model,{...d,certificate:p.certificate}),covered=new Set(c.traps.map(t=>t.phase));
  // Direct constructed losses are tactical; run the revised analyzer only
  // at verified anchors to seek additional strategic evidence.
  const anchors=c.traps.map(t=>({phase:t.phase,decision:analyzeTemporal(makeSnapshot(model,c.stacks,opts(c),t.prefix),{seed})}));
  const contrasts=anchors.filter(a=>a.decision.strategicContrast).map(a=>a.phase);
  const score=100*(Number(covered.has('middle'))+Number(covered.has('late')))+10*covered.size+contrasts.length;
  attempts.push({attempt,limit,diagnostics,rejected:c.rejected,phases:[...covered],contrasts,score});
  if(!best||score>best.score)best={...c,anchors,contrasts,score};
  if(covered.size===3&&contrasts.length)break;
 }
 if(!best||!best.traps.length){
  if(old.certificate&&preserved.length)best={stacks:old.stacks,solution:old.solution,certificate:old.certificate,traps:preserved,anchors:old.anchors??[],contrasts:old.contrasts??[],score:10,fallback:true};
  else return {ok:false,reason:'No verified inverse target',attempts,preserved:preserved.length};
 }
 const matched=distributeQueue(queueOf(best),seed),mp=findSpatialWitness(model,matched.stacks,matched.solution,{...opts(best),maxChecks});
 const matchedOk=mp.ok&&verifySpatialWitness(model,matched.stacks,mp.certificate).ok&&capacitySignature(matched.stacks)===capacitySignature(best.stacks);
 const phases=[...new Set(best.traps.map(t=>t.phase))],ok=phases.length===3&&best.contrasts.length>0&&matchedOk&&preserved.length>0;
 return {...best,ok,reason:ok?null:'Progressive inverse gate not met',phases,attempts,preserved:preserved.length,prior:old.certificate?{stacks:old.stacks,certificate:old.certificate,traps:preserved}:null,matched:matchedOk?{...matched,certificate:mp.certificate}:null};
}
