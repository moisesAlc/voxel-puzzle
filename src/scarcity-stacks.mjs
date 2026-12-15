// GP-13.8.4.4.1: localized partial-scarcity construction, offline.
import {findSpatialWitness,verifySpatialWitness} from './spatial-solvability.mjs';
import {createSimulator,replayCertificate} from './gameplay-simulator.mjs';
import {createVoxelGrid,createView,visibleVoxels,cellKey} from './voxel-visibility.mjs';
import {distributeQueue} from './four-stacks.mjs';
import {makeSnapshot} from './critical-decisions.mjs';
import {mixedSearch,analyzeTemporal,replayEvidence} from './temporal-analysis.mjs';
import {searchForkBlocks} from './fork-analysis.mjs';
import {seededRandom} from './gameplay-agents.mjs';
import {verifyDistributedTrap} from './distributed-stacks.mjs';
const phases=['early','middle','late'];
const phase=f=>f<1/3?'early':f<2/3?'middle':'late';
const opts=q=>({cameras:q.certificate.cameras,minSamples:q.certificate.minSamples,activeSlots:5,maxActions:3000});
export function competitionPairs(queue,start,end,supply){
 const out=[];
 for(let i=start;i<=end;i++)for(let j=i+1;j<=end;j++){
  const a=queue[i],b=queue[j],s=supply[a.c]??0;
  if(a.c===b.c&&a.n<=s&&b.n<=s&&a.n+b.n>s)out.push({i,j,c:a.c,supply:s,deficit:a.n+b.n-s});
 }
 return out.sort((a,b)=>b.deficit-a.deficit||a.j-b.j||a.i-b.i);
}
export function capacitySignature(stacks){return stacks.flat().map(q=>q.c+':'+q.n).sort().join('|');}
function queueOf(q){const off=[0,0,0,0];return q.certificate.actions.filter(a=>a.type==='select').map(a=>({...q.stacks[a.stack][off[a.stack]++]}));}
function split(queue,limit){return queue.flatMap(q=>Array.from({length:Math.ceil(q.n/limit)},(_,i)=>({c:q.c,n:Math.min(limit,q.n-i*limit)})));}
function checkpointSupply(grid,views,minSamples){
 const ids=new Set(),visible=Array(views.length),total={};
 for(const v of grid.values())total[v.c]=(total[v.c]??0)+1;
 for(let i=0;i<views.length;i++){
  const counts={};
  for(const {voxel:v} of visibleVoxels(grid,views[i],{minSamples})){ids.add(cellKey(v.x,v.y,v.z));counts[v.c]=(counts[v.c]??0)+1;}
  visible[i]=counts;
 }
 const accessible={};for(const id of ids){const c=grid.get(id).c;accessible[c]=(accessible[c]??0)+1;}
 return {total,accessible,visible};
}
// Use exact reference geometry at batch boundaries. Union of sampled camera
// visibility is a static estimate, not a bound on future collection.
function scan(model,q,queue,maxWindow){
 const grid=createVoxelGrid(model.voxels),views=q.certificate.cameras.map(createView),out=[],diagnostics=[];
 let i=0,camera=0;
 for(const a of q.certificate.actions){
  if(a.type==='collect'){grid.delete(a.voxel);camera=a.camera;continue;}
  const fraction=1-grid.size/model.voxels.length,end=Math.min(queue.length-1,i+maxWindow-1);
  if(end-i<5){diagnostics.push({index:i,phase:phase(fraction),reason:'window-too-short'});i++;continue;}
  const s=checkpointSupply(grid,views,q.certificate.minSamples);
  const pairs=competitionPairs(queue,i,end,s.visible[camera]),future=[];
  for(let j=i+1;j<=end;j++){
   const b=queue[j],avail=s.accessible[b.c]??0;
   if(avail<b.n||avail<(s.total[b.c]??0))future.push({index:j,color:b.c,accessible:avail,total:s.total[b.c],demand:b.n});
  }
  // Prefer actual current-view competition; retain partial-supply candidates
  // even if they have no competition pair. All eventual claims require replay.
  if(!pairs.length&&!future.length)diagnostics.push({index:i,phase:phase(fraction),reason:'no-local-scarcity'});
  else out.push({start:i,end,fraction,phase:phase(fraction),pairs,future,accessible:s.accessible,visible:s.visible[camera]});
  i++;
 }
 return {out,diagnostics};
}
export function constructLocalized(queue,windows,seed){
 const random=seededRandom(seed),owners=queue.map(()=>Math.floor(random()*4)),used=new Set(),plans=[];
 for(const w of windows){
  if(!Number.isInteger(w.start)||!Number.isInteger(w.end)||w.start<0||w.end>=queue.length||w.end<w.start)throw Error('Invalid localized window');
  for(let i=w.start;i<=w.end;i++){if(used.has(i))throw Error('Overlapping windows');used.add(i);}
  const safe=Math.floor(random()*4),risk=[0,1,2,3].filter(p=>p!==safe);
  for(let i=w.start;i<=w.end;i++)owners[i]=safe;
  const pair=w.pairs[0],reserved=new Set([w.start]);
  if(pair){
   owners[pair.i]=risk[0];owners[pair.j]=risk[1];reserved.add(pair.i);reserved.add(pair.j);
  }
  const indices=w.future.map(x=>x.index).filter(i=>!reserved.has(i));
  for(let j=0;j<indices.length&&j<5;j++)owners[indices[j]]=risk[(j+(pair?2:0))%3];
  // Keep at least one enabling batch in a separate pile when possible.
  plans.push({...w,safe,pair:pair??null});
 }
 const stacks=[[],[],[],[]];queue.forEach((q,i)=>stacks[owners[i]].push({...q}));
 return {stacks,solution:owners,plans};
}
export function selectWindows(opportunities,rank=0){
 const windows=[];
 for(const p of ['late','middle','early']){
  const candidates=opportunities.filter(w=>w.phase===p&&!windows.some(x=>w.start<=x.end&&x.start<=w.end))
   .sort((a,b)=>Number(b.pairs.length>0)-Number(a.pairs.length>0)||b.future.length-a.future.length||a.start-b.start);
  if(candidates.length)windows.push(candidates[rank%candidates.length]);
 }
 return windows.sort((a,b)=>a.start-b.start);
}
export function candidateScore(c){
 const phases=new Set(c.traps.map(t=>t.phase));
 const contrasts=new Set(c.anchors.filter(a=>a.decision.strategicContrast).map(a=>a.phase));
 const branches=c.anchors.flatMap(a=>a.decision.branches),risky=branches.filter(b=>b.blockWitness!==null),recoverable=risky.filter(b=>b.winWitness!==null).length;
 return [Number(phases.size===3&&contrasts.size>0),Number(phases.has('late'))+Number(phases.has('middle')),phases.size,contrasts.size,c.anchors.filter(a=>a.decision.strategicCandidate).length,recoverable,-risky.filter(b=>b.immediateBlock).length];
}
export function betterCandidate(a,b){if(!b)return true;const x=candidateScore(a),y=candidateScore(b);for(let i=0;i<x.length;i++)if(x[i]!==y[i])return x[i]>y[i];return false;}
function referencePrefixes(model,q){
 const win=replayCertificate(model,q.stacks,q.certificate,{activeSlots:5});if(!win.ok)throw Error('Reference replay failed');
 const history=win.history.map(x=>x.action),prefixes=[];
 for(let i=0;i<history.length;i++)if(history[i].type==='select')prefixes.push(i);
 return {history,prefixes};
}
function evaluate(model,q,seed){
 const {history,prefixes}=referencePrefixes(model,q),traps=[],anchors=[],rejections=[];
 // Analyze planned window anchors only, plus nearby decisions (bounded).
 const indices=[...new Set(q.plans.flatMap(w=>[w.start,w.start+1,w.start+2].filter(i=>i<=w.end)))];
 for(const index of indices){
  if(prefixes[index]===undefined)continue;
  const prefix=history.slice(0,prefixes[index]),snapshot=makeSnapshot(model,q.stacks,opts(q),prefix);
  const decision=analyzeTemporal(snapshot,{seed,selectionNodes:48,mixedNodes:96,mixedDepth:12,maxRotations:3});
  anchors.push({index,phase:decision.phase,decision});
  const winners=decision.branches.filter(b=>b.winWitness!==null),losers=decision.branches.filter(b=>b.blockWitness!==null);
  let found=false;
  for(const b of losers){
   const w=winners.find(x=>x.stack!==b.stack);if(!w)continue;
   const loss=[{type:'select',stack:b.stack},...b.blockWitness],win=[{type:'select',stack:w.stack},...w.winWitness];
   const t={phase:decision.phase,fraction:decision.fraction,prefix,loss,win,mechanism:'localized-scarcity',evidence:replayEvidence(snapshot,loss)};
   if(!verifyDistributedTrap(model,q,t))throw Error('Independent trap replay failed');
   traps.push(t);found=true;break;
  }
  if(!found)rejections.push({index,phase:decision.phase,reason:'no-distinct-win-block-witness',branches:decision.branches.length});
 }
 return {...q,traps,anchors,rejections};
}
export function generateScarcityStacks(model,baseline,{seed=1,maxCandidates=6,maxWindow=16,maxChecks=20000}={}){
 if(!Number.isSafeInteger(maxCandidates)||maxCandidates<1||!Number.isSafeInteger(maxWindow)||maxWindow<6)throw Error('Invalid generation limits');
 if(!baseline?.ok||!verifySpatialWitness(model,baseline.stacks,baseline.certificate).ok)return {ok:false,status:'unproven',reason:'Baseline certificate required',attempts:[]};
 const attempts=[],prepared=new Map();let best=null;
 for(let attempt=0;attempt<maxCandidates;attempt++){
  const limit=[10,5,3][attempt%3];
  if(!prepared.has(limit)){
   const queue=split(queueOf(baseline),limit),linear=distributeQueue(queue,seed);
   const p=findSpatialWitness(model,linear.stacks,linear.solution,{...opts(baseline),maxChecks});
   prepared.set(limit,p.ok?{queue,scan:scan(model,{...linear,certificate:p.certificate},queue,maxWindow)}:{reason:p.reason});
  }
  const data=prepared.get(limit);
  if(!data.queue){attempts.push({attempt,limit,reason:'split-reference-unproven',detail:data.reason});continue;}
  const windows=selectWindows(data.scan.out,Math.floor(attempt/3));
  const diagnostics={opportunities:data.scan.out.map(w=>({start:w.start,end:w.end,phase:w.phase,pairs:w.pairs.length,future:w.future.length})),rejected:data.scan.diagnostics,selected:windows.map(w=>({start:w.start,end:w.end,phase:w.phase}))};
  if(!windows.length){attempts.push({attempt,limit,reason:'no-window',diagnostics});continue;}
  const d=constructLocalized(data.queue,windows,seed+attempt),proof=findSpatialWitness(model,d.stacks,d.solution,{...opts(baseline),maxChecks});
  if(!proof.ok||!verifySpatialWitness(model,d.stacks,proof.certificate).ok){attempts.push({attempt,limit,reason:'candidate-unproven',diagnostics});continue;}
  const c=evaluate(model,{...d,certificate:proof.certificate},seed);
  attempts.push({attempt,limit,score:candidateScore(c),phases:[...new Set(c.traps.map(t=>t.phase))],diagnostics,rejections:c.rejections});
  if(betterCandidate(c,best))best=c;
  if(candidateScore(c)[0])break;
 }
 if(!best)return {ok:false,status:'unproven',reason:'No verified candidate',attempts};
 // Matched control uses the exact same chronological color/capacity multiset.
 const queue=queueOf(best),matched=distributeQueue(queue,seed),mp=findSpatialWitness(model,matched.stacks,matched.solution,{...opts(best),maxChecks});
 const matchedOk=mp.ok&&verifySpatialWitness(model,matched.stacks,mp.certificate).ok&&capacitySignature(matched.stacks)===capacitySignature(best.stacks);
 const covered=[...new Set(best.traps.map(t=>t.phase))],contrasts=[...new Set(best.anchors.filter(a=>a.decision.strategicContrast).map(a=>a.phase))];
 const ok=covered.length===3&&contrasts.length>0&&matchedOk;
 return {...best,ok,status:ok?'proven':'unproven',reason:ok?null:!matchedOk?'Matched control unproven':'Missing phase trap or strategic contrast',attempts,phases:covered,contrasts,matched:matchedOk?{...matched,certificate:mp.certificate}:null,score:candidateScore(best)};
}
