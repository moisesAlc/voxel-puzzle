// GP-13.8.4.3 — bounded temporal counterfactuals, offline only.
import {createSimulator} from './gameplay-simulator.mjs';
import {createAgent,runAgent} from './gameplay-agents.mjs';
import {makeSnapshot,restoreSnapshot,branchSnapshot,summarizeDecisions} from './critical-decisions.mjs';
import {searchForkBlocks} from './fork-analysis.mjs';
import {riskOrder} from './risk-search.mjs';
export const THRESHOLDS=Object.freeze([0,.2,.4,.6,.8]);
// Replay-derived evidence: a tick alone is not proof of collection, and
// a subsequent selection must follow a real removal, not merely coexist.
export function replayEvidence(snapshot,path){
 const sim=restoreSnapshot(snapshot);
 let collected=0,selectionAfterCollection=false,productiveTicks=0,rotations=0;
 for(const a of path){
  const r=sim.step(a);if(!r.ok)return {ok:false,status:sim.summary().status,reason:r.reason};
  if(a.type==='select'&&collected>0)selectionAfterCollection=true;
  if(a.type==='rotate')rotations++;
  if(r.launches.length){collected+=r.launches.length;productiveTicks++;}
 }
 return {ok:true,status:sim.summary().status,collected,productiveTicks,rotations,selectionAfterCollection};
}
export function verifyOutcome(snapshot,path,status){
 const e=replayEvidence(snapshot,path);return e.ok&&e.status===status;
}
// Separate old proxy from stricter evidence of a choice-sensitive delayed
// consequence. A win and a loss after the same choice show recoverability,
// not that the first choice forces defeat. No missing witness proves safety.
export function classifyTemporal(branches){
 const wins=branches.filter(b=>b.winWitness!==null),losses=branches.filter(b=>b.blockWitness!==null);
 const critical=wins.some(w=>losses.some(l=>l.stack!==w.stack));
 const tactical=critical&&losses.some(l=>!l.immediatelyFillable&&wins.some(w=>w.stack!==l.stack));
 const strategicCandidate=critical&&losses.some(l=>l.immediatelyFillable&&l.delayedCollection&&wins.some(w=>w.stack!==l.stack&&w.immediatelyFillable));
 // A stricter contrast: a distinct locally fillable choice has a winning
 // witness and no observed loss, whereas the risky choice has a verified
 // collection -> selection -> block path. Not proof that the comparator is safe.
 const strategicContrast=strategicCandidate&&losses.some(l=>l.immediatelyFillable&&l.delayedCollection&&wins.some(w=>w.stack!==l.stack&&w.immediatelyFillable&&w.blockWitness===null));
 return {critical,tactical,strategicCandidate,strategicContrast,risky:losses.length,recoverable:losses.filter(b=>b.winWitness!==null).length};
}
// Exact gameplay identity within a single search. Full ordered grid and queues,
// ordered slots, camera and remaining budget; counters unrelated to legality omitted.
export function mixedKey(s){
 return JSON.stringify([s.voxels,s.columns,s.slots,s.camera,s.status,s.options.maxActions-s.counters.actions]);
}
export function mixedSearch(root,{maxNodes=24,maxDepth=8,maxRotations=2}={}){
 if(!Number.isSafeInteger(maxNodes)||maxNodes<1||!Number.isSafeInteger(maxDepth)||maxDepth<0||!Number.isSafeInteger(maxRotations)||maxRotations<0)throw Error('Invalid mixed bounds');
 const frontier=[{parent:root,action:null,path:[]}],seen=new Map();
 let nodes=0,duplicates=0,depthCuts=0,rotationOmissions=0,block=null,win=null;
 while(frontier.length&&nodes<maxNodes){
  const {parent,action,path}=frontier.pop(),sim=parent.fork();
  if(action&&!sim.step(action).ok)throw Error('Illegal mixed action');
  nodes++;const status=sim.summary().status;
  if(status==='blocked'){block??=path;if(win!==null)break;continue;}
  if(status==='won'){win??=path;if(block!==null)break;continue;}
  if(status!=='playing')continue;
  if(path.length>=maxDepth){depthCuts++;continue;}
  const key=mixedKey(sim.snapshot()),left=maxDepth-path.length;
  if((seen.get(key)??-1)>=left){duplicates++;continue;}seen.set(key,left);
  const o=sim.observe(),actions=[];
  // Give productive collection a chance before further risky selections.
  if(o.states.includes('collecting'))actions.push({type:'tick'});
  for(const stack of riskOrder(o))actions.push({type:'select',stack});
  // Deterministic bounded camera subset; prioritize quarter/half orbit offsets.
  const order=[Math.max(1,Math.floor(o.cameraCount/2)),Math.max(1,Math.floor(o.cameraCount/4)),...Array.from({length:o.cameraCount-1},(_,i)=>i+1)];
  const cameras=[...new Set(order.map(d=>(o.camera+d)%o.cameraCount))].filter(c=>c!==o.camera);
  rotationOmissions+=Math.max(0,cameras.length-maxRotations);
  for(const camera of cameras.slice(0,maxRotations))actions.push({type:'rotate',camera});
  for(const a of actions.reverse())frontier.push({parent:sim,action:a,path:[...path,a]});
 }
 return {nodes,duplicates,depthCuts,rotationOmissions,frontierRemaining:frontier.length,block,win};
}
function rollout(root,kind,seed,maxActions){
 const sim=root.fork(),policy=createAgent(kind,{seed}),path=[];
 while(path.length<maxActions&&sim.summary().status==='playing'){
  const a=policy(sim.observe());if(!a)break;
  if(!sim.step(a).ok)throw Error('Illegal rollout');path.push(a);
 }
 return {kind,status:sim.summary().status,path};
}
export function analyzeTemporal(snapshot,{seed=1,selectionNodes=24,mixedNodes=24,mixedDepth=8,maxRotations=2,rolloutActions=1000}={}){
 if(!Number.isSafeInteger(rolloutActions)||rolloutActions<0)throw Error('Invalid rollout limit');
 const root=createSimulator(snapshot.model,snapshot.stacks,{...snapshot.options,cacheEnabled:true});
 for(const a of snapshot.actions)if(!root.step(a).ok)throw Error('Invalid prefix');
 const ref=restoreSnapshot(snapshot);
 if(JSON.stringify(root.observe())!==JSON.stringify(ref.observe()))throw Error('Root observation mismatch');
 const o=root.observe(),counts=new Map(),demand=new Map(),branches=[];
 for(const v of o.visible)counts.set(v.c,(counts.get(v.c)||0)+1);
 for(const q of o.slots)if(q)demand.set(q.c,(demand.get(q.c)||0)+q.n);
 for(const stack of o.status==='playing'?o.legalStacks:[]){
  const a={type:'select',stack},child=root.fork();if(!child.step(a).ok)throw Error('Illegal selection');
  const replayChild=branchSnapshot(snapshot,a);
  const selection=searchForkBlocks(replayChild,{maxNodes:selectionNodes});
  const mixed=mixedSearch(child,{maxNodes:mixedNodes,maxDepth:mixedDepth,maxRotations});
  const runs=['greedy','strategic'].map(kind=>rollout(child,kind,seed,rolloutActions));
  const losses=[...(selection.found?[selection.path]:[]),...(mixed.block!==null?[mixed.block]:[]),...runs.filter(r=>r.status==='blocked').map(r=>r.path)];
  const wins=[...(mixed.win!==null?[mixed.win]:[]),...runs.filter(r=>r.status==='won').map(r=>r.path)];
  losses.sort((a,b)=>a.length-b.length);
  const blockWitness=losses[0]??null,winWitness=wins[0]??null;
  const lossEvidence=losses.map(p=>replayEvidence(replayChild,p));
  const winEvidence=wins.map(p=>replayEvidence(replayChild,p));
  if(lossEvidence.some(e=>!e.ok||e.status!=='blocked'))throw Error('Unverified loss');
  if(winEvidence.some(e=>!e.ok||e.status!=='won'))throw Error('Unverified win');
  const q=o.stacks[stack][0],visibleAvailable=Math.max(0,(counts.get(q.c)||0)-(demand.get(q.c)||0));
  const immediateBlock=child.summary().status==='blocked';
  // Stronger delayed-risk proxy: the same initially fillable choice admits
  // a blocked continuation AFTER real collection, not merely extra selects.
  const legacyDelayedCollection=losses.some(p=>p.some(a=>a.type==='tick')&&p.some(a=>a.type==='select'));
  const delayedCollection=lossEvidence.some(e=>e.collected>0&&e.selectionAfterCollection);
  branches.push({stack,collector:q,visibleAvailable,immediatelyFillable:visibleAvailable>=q.n,immediateBlock,winWitness,blockWitness,blockSelections:blockWitness===null?null:1+blockWitness.filter(a=>a.type==='select').length,delayedCollection,legacyDelayedCollection,lossEvidence,winEvidence,selectionFound:selection.found,mixedFound:mixed.block!==null,mixedOnly:mixed.block!==null&&!selection.found,selectionNodes:selection.nodes,mixed,losses,wins,rollouts:runs.map(({path,...r})=>r),classification:immediateBlock?'forced-block':winWitness!==null&&blockWitness!==null?'recoverable-risk':winWitness!==null?'win-witness':blockWitness!==null?'block-witness':'inconclusive'});
 }
 const classification=classifyTemporal(branches);
 const legacy=classifyTemporal(branches.map(b=>({...b,delayedCollection:b.legacyDelayedCollection})));
 const fraction=snapshot.summary.collectionFraction,phase=fraction<1/3?'early':fraction<2/3?'middle':'late';
 return {fraction,phase,...classification,legacyStrategicCandidate:legacy.strategicCandidate,branches};
}
// One pressure sample per phase (first selectable state >=80% occupied),
// plus pre-terminal-block state and threshold samples; merge identical prefixes.
export function sampleTemporal(model,stacks,options,{kind,seed=1,certificate,maxActions=3000,thresholds=THRESHOLDS}={}){
 if(!Number.isSafeInteger(maxActions)||maxActions<1||!Array.isArray(thresholds)||thresholds.some((t,i)=>!Number.isFinite(t)||t<0||t>=1||(i>0&&t<=thresholds[i-1])))throw Error('Invalid sampling settings');
 const opts={...options,maxActions},sim=createSimulator(model,stacks,{...opts,cacheEnabled:true}),actions=[],samples=new Map(),pressure=new Set();let t=0;
 const ref=kind==='reference'?runAgent(kind,model,stacks,{...options,certificate}):null;
 if(ref&&ref.status!=='won')throw Error('Invalid reference');
 const policy=ref?null:createAgent(kind,{seed});
 function capture(source,marks=[]){
  const n=actions.length;
  if(!samples.has(n))samples.set(n,{sources:[],thresholds:[],snapshot:makeSnapshot(model,stacks,opts,actions)});
  const s=samples.get(n);if(!s.sources.includes(source))s.sources.push(source);s.thresholds.push(...marks);
 }
 while(sim.summary().status==='playing'){
  const o=sim.observe(),a=ref?ref.history[actions.length]?.action:policy(o);
  if(!a)break;
  const fraction=sim.summary().collectionFraction,phase=fraction<1/3?'early':fraction<2/3?'middle':'late';
  if(o.legalStacks.length){
   const marks=[];while(t<thresholds.length&&fraction>=thresholds[t])marks.push(thresholds[t++]);
   if(marks.length)capture('threshold',marks);
   if(o.slots.filter(Boolean).length/o.activeSlots>=.8&&!pressure.has(phase)){pressure.add(phase);capture('pressure');}
  }
  // Probe actual action on fork only when it could produce a block, then
  // capture before it. The main trajectory is advanced exactly once.
  const probe=sim.fork();const result=probe.step(a);if(!result.ok)throw Error('Illegal trajectory');
  if(result.status==='blocked')capture('pre-block');
  if(!sim.step(a).ok)throw Error('Illegal trajectory');actions.push(a);
 }
 const m=sim.summary();return {kind,seed,status:m.status==='playing'?'policy-stopped':m.status,metrics:m,samples:[...samples.values()],missedThresholds:thresholds.slice(t)};
}
export function temporalSummary(decisions){
 const base=summarizeDecisions(decisions),branches=decisions.flatMap(d=>d.branches);
 return {...base,legacyStrategicCandidates:decisions.filter(d=>d.legacyStrategicCandidate).length,strategicContrasts:decisions.filter(d=>d.strategicContrast).length,mixedOnly:branches.filter(b=>b.mixedOnly).length,selectionFound:branches.filter(b=>b.selectionFound).length,mixedFound:branches.filter(b=>b.mixedFound).length,selectionNodes:branches.reduce((n,b)=>n+b.selectionNodes,0),mixedNodes:branches.reduce((n,b)=>n+b.mixed.nodes,0)};
}
