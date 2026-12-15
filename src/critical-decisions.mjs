// GP-13.8.4: replay-based snapshots and bounded counterfactual witnesses.
// Offline analyst only. Never pass snapshots or certificates to player policies.
import {createSimulator} from './gameplay-simulator.mjs';
import {createAgent} from './gameplay-agents.mjs';
const clone=structuredClone;
export function makeSnapshot(model,stacks,options,actions=[]){
 const sim=createSimulator(model,stacks,options);
 for(const action of actions){const r=sim.step(action);if(!r.ok)throw Error('Invalid snapshot prefix: '+r.reason);}
 return {version:1,model:clone(model),stacks:clone(stacks),options:clone(options),actions:clone(actions),summary:sim.summary()};
}
export function restoreSnapshot(s){
 if(s?.version!==1)throw Error('Invalid snapshot version');
 const sim=createSimulator(s.model,s.stacks,s.options);
 for(const a of s.actions){if(!sim.step(a).ok)throw Error('Invalid snapshot replay');}
 if(JSON.stringify(sim.summary())!==JSON.stringify(s.summary))throw Error('Snapshot summary mismatch');
 return sim;
}
export function branchSnapshot(s,action){
 const sim=restoreSnapshot(s),r=sim.step(action);
 if(!r.ok)throw Error('Illegal branch: '+r.reason);
 return {...clone(s),actions:[...clone(s.actions),clone(action)],summary:sim.summary()};
}
// Enumerate selection-only continuations up to a bounded depth. No pruning
// claim about rotations/ticks: absence of a witness never proves safety.
export function searchSelectionBlocks(s,{maxDepth=5,maxNodes=64}={}){
 if(!Number.isInteger(maxDepth)||maxDepth<0||!Number.isInteger(maxNodes)||maxNodes<1)throw Error('Invalid search bounds');
 const sim=restoreSnapshot(s),queue=[{path:[],sim}],initial=s.summary;
 // Replay each child from the original snapshot, avoiding shared mutable state.
 let nodes=0;
 while(queue.length&&nodes<maxNodes){
  const {path,sim:current}=queue.shift();nodes++;
  if(current.summary().status==='blocked')return {found:true,path,nodes,metrics:current.summary()};
  if(path.length>=maxDepth||current.summary().status!=='playing')continue;
  for(const stack of current.observe().legalStacks){
   if(queue.length+nodes>=maxNodes)break;
   const next=[...path,{type:'select',stack}],child=restoreSnapshot(s);
   for(const a of next)if(!child.step(a).ok)throw Error('Illegal search continuation');
   queue.push({path:next,sim:child});
  }
 }
 return {found:false,nodes,reason:'No block witness within selection-only budget',initialStatus:initial.status};
}
function rollout(s,kind,maxActions,seed){
 const sim=restoreSnapshot(s),policy=createAgent(kind,{seed}),path=[];
 for(let i=0;i<maxActions&&sim.summary().status==='playing';i++){
  const a=policy(sim.observe());if(!a)break;
  const r=sim.step(a);if(!r.ok)throw Error('Policy emitted illegal action');
  path.push(a);
 }
 const metrics=sim.summary();
 return {kind,status:metrics.status==='playing'?'inconclusive':metrics.status,path,metrics};
}
export function analyzeDecision(s,{maxDepth=5,maxNodes=64,rolloutActions=1200,seed=1,policies=['greedy','strategic']}={}){
 if(!Number.isInteger(rolloutActions)||rolloutActions<0)throw Error('Invalid rollout budget');
 const sim=restoreSnapshot(s),o=sim.observe(),visible=new Map(),demand=new Map();
 for(const v of o.visible)visible.set(v.c,(visible.get(v.c)||0)+1);
 for(const q of o.slots)if(q)demand.set(q.c,(demand.get(q.c)||0)+q.n);
 const branches=[];
 for(const stack of o.status==='playing'?o.legalStacks:[]){
  const q=o.stacks[stack][0],available=Math.max(0,(visible.get(q.c)||0)-(demand.get(q.c)||0));
  const child=branchSnapshot(s,{type:'select',stack});
  const block=searchSelectionBlocks(child,{maxDepth,maxNodes});
  const runs=policies.map(kind=>rollout(child,kind,rolloutActions,seed));
  const win=runs.find(r=>r.status==='won'),loss=runs.find(r=>r.status==='blocked');
  const blockWitness=block.found?block.path:loss?.path??null;
  const winWitness=win?.path??null;
  // A terminal blocked child is the only inevitable-loss classification.
  // All other block witnesses demonstrate existence, not forced loss.
  const immediateBlock=child.summary.status==='blocked';
  branches.push({stack,collector:q,visibleAvailable:available,immediatelyFillable:available>=q.n,immediateBlock,winWitness,blockWitness,blockSelections:blockWitness?1+blockWitness.filter(a=>a.type==='select').length:null,blockNodes:block.nodes,rollouts:runs.map(({path,...r})=>r),classification:immediateBlock?'forced-block':winWitness&&blockWitness?'recoverable-risk':winWitness?'win-witness':blockWitness?'block-witness':'inconclusive'});
 }
 const wins=branches.filter(b=>b.winWitness!==null),losses=branches.filter(b=>b.blockWitness!==null);
 const critical=wins.some(w=>losses.some(l=>l.stack!==w.stack));
 // Tactical proxy: losing alternative not immediately fillable. Strategic
 // candidate: two locally fillable choices, one with a delayed block witness.
 const tactical=critical&&losses.some(l=>!l.immediatelyFillable&&wins.some(w=>w.stack!==l.stack));
 const strategicCandidate=critical&&losses.some(l=>l.immediatelyFillable&&l.blockSelections>1&&wins.some(w=>w.stack!==l.stack&&w.immediatelyFillable));
 const risky=losses.length,recoverable=losses.filter(b=>b.winWitness!==null).length;
 const fraction=s.summary.collectionFraction,phase=fraction<1/3?'early':fraction<2/3?'middle':'late';
 return {fraction,phase,critical,tactical,strategicCandidate,risky,recoverable,branches};
}
export function summarizeDecisions(decisions){
 const n=decisions.length,branches=decisions.flatMap(d=>d.branches),risky=branches.filter(b=>b.blockWitness!==null),recoverable=risky.filter(b=>b.winWitness!==null);
 return {states:n,branches:branches.length,critical:decisions.filter(d=>d.critical).length,tactical:decisions.filter(d=>d.tactical).length,strategicCandidates:decisions.filter(d=>d.strategicCandidate).length,immediateBlocks:branches.filter(b=>b.immediateBlock).length,risky:risky.length,recoverable:recoverable.length,recoveryLowerBound:risky.length?recoverable.length/risky.length:null,inconclusive:branches.filter(b=>b.classification==='inconclusive').length,meanBlockSelections:risky.length?risky.reduce((sum,b)=>sum+b.blockSelections,0)/risky.length:null,phases:Object.fromEntries(['early','middle','late'].map(p=>[p,{states:decisions.filter(d=>d.phase===p).length,critical:decisions.filter(d=>d.phase===p&&d.critical).length,strategicCandidates:decisions.filter(d=>d.phase===p&&d.strategicCandidate).length}]))};
}
// Sample at first certificate selection at or beyond each progress threshold.
// Reference path only: not representative of all reachable states.
export function sampleCertificate(model,stacks,certificate,{activeSlots=5,thresholds=[0,.2,.4,.6,.8],maxActions=10000}={}){
 const options={cameras:certificate.cameras,minSamples:certificate.minSamples,activeSlots,maxActions};
 const sim=createSimulator(model,stacks,options),actions=[],out=[];let t=0,camera=0;
 for(const a of certificate.actions){
  if(a.type==='select'){
   if(t<thresholds.length&&sim.summary().collectionFraction>=thresholds[t]){
    out.push(makeSnapshot(model,stacks,options,actions));
    while(t<thresholds.length&&sim.summary().collectionFraction>=thresholds[t])t++;
   }
   const step={type:'select',stack:a.stack};if(!sim.step(step).ok)throw Error('Invalid certificate selection');actions.push(step);
  }else{
   if(camera!==a.camera){const step={type:'rotate',camera:a.camera};if(!sim.step(step).ok)throw Error('Invalid certificate rotation');actions.push(step);camera=a.camera;}
   const step={type:'tick'},r=sim.step(step);
   if(!r.ok||r.launches.length!==1||r.launches[0].voxel!==a.voxel||r.launches[0].slot!==a.slot)throw Error('Certificate divergence');
   actions.push(step);
  }
 }
 if(sim.summary().status!=='won')throw Error('Incomplete certificate');
 return out;
}
