// GP-13.8.4.2 — fast selection search and trajectory sampling, offline.
import {createSimulator} from './gameplay-simulator.mjs';
import {restoreSnapshot,makeSnapshot} from './critical-decisions.mjs';
import {riskOrder,selectionStateKey,verifyBlockWitness} from './risk-search.mjs';
import {createAgent,runAgent} from './gameplay-agents.mjs';
import {performance} from 'node:perf_hooks';
export function searchForkBlocks(snapshot,{maxDepth=5,maxNodes=24,cacheEnabled=true}={}){
 if(!Number.isSafeInteger(maxDepth)||maxDepth<0||!Number.isSafeInteger(maxNodes)||maxNodes<1)throw Error('Invalid bounds');
 const start=performance.now();
 // One independent replay per root. Cache-enabled root built by replay,
 // so the old restoreSnapshot remains an independent verification path.
 const reference=restoreSnapshot(snapshot);
 const root=createSimulator(snapshot.model,snapshot.stacks,{...snapshot.options,cacheEnabled});
 for(const a of snapshot.actions)if(!root.step(a).ok)throw Error('Invalid prefix');
 if(JSON.stringify(root.summary())!==JSON.stringify(reference.summary()))throw Error('Root replay mismatch');
 const seen=new Set(),frontier=[{parent:null,action:null,path:[],offsets:[0,0,0,0]}];
 let nodes=0,duplicates=0,expansions=0,forks=0,maxReachedDepth=0,depthCutoffs=0,observationHits=0,observationMisses=0,found=null,metrics=null;
 while(frontier.length&&nodes<maxNodes){
  const {parent,action,path,offsets}=frontier.pop();
  const sim=parent?parent.fork():root;
  if(parent){forks++;if(!sim.step(action).ok)throw Error('Illegal fork step');}
  nodes++;maxReachedDepth=Math.max(maxReachedDepth,path.length);
  const m=sim.summary();
  if(m.status==='blocked'){found=path;metrics=m;break;}
  if(m.status!=='playing')continue;
  if(path.length>=maxDepth){depthCutoffs++;continue;}
  const o=sim.observe(),stats=sim.cacheStats();observationHits+=stats.observationHits;observationMisses+=stats.observationMisses;
  const key=selectionStateKey(o,offsets);
  if(seen.has(key)){duplicates++;continue;}seen.add(key);expansions++;
  for(const stack of riskOrder(o).reverse()){
   const a={type:'select',stack},next=offsets.slice();next[stack]++;
   frontier.push({parent:sim,action:a,path:[...path,a],offsets:next});
  }
 }
 const elapsedMs=performance.now()-start;
 if(found!==null&&!verifyBlockWitness(snapshot,found))throw Error('Fork witness replay failed');
 return {found:found!==null,path:found,metrics,nodes,duplicates,expansions,forks,maxReachedDepth,depthCutoffs,observationHits,observationMisses,replaySteps:2*snapshot.actions.length,elapsedMs,reason:found!==null?'verified-block':frontier.length?'node-budget':depthCutoffs?'depth-limit':'selection-frontier-exhausted'};
}
// Sample the first selectable state at or beyond each threshold, plus the
// pre-blocking selection (if any). Agent policies see observations only.
export function sampleTrajectory(model,stacks,options,{kind,seed=1,certificate,thresholds=[0,.34,.67],maxActions=3000}={}){
 if(!Array.isArray(thresholds)||thresholds.some((t,i)=>!Number.isFinite(t)||t<0||t>=1||i&&t<=thresholds[i-1]))throw Error('Invalid thresholds');
 const opts={...options,maxActions,cacheEnabled:true};
 const sim=createSimulator(model,stacks,opts),actions=[],samples=[];let t=0,preBlock=null;
 const reference=kind==='reference'?runAgent(kind,model,stacks,{...options,certificate}):null;
 if(reference&&reference.status!=='won')throw Error('Invalid reference');
 const policy=reference?null:createAgent(kind,{seed});
 while(sim.summary().status==='playing'){
  const a=reference?reference.history[actions.length]?.action:policy(sim.observe());
  if(!a)break;
  let candidate=null;
  if(a.type==='select'){
   const fraction=sim.summary().collectionFraction;
   if(t<thresholds.length&&fraction>=thresholds[t]){
    const covered=[];while(t<thresholds.length&&fraction>=thresholds[t])covered.push(thresholds[t++]);
    samples.push({source:'threshold',thresholds:covered,snapshot:makeSnapshot(model,stacks,options,actions)});
   }
   candidate=actions.slice();
  }
  const r=sim.step(a);if(!r.ok)throw Error('Illegal trajectory action');actions.push(a);
  if(r.status==='blocked'&&candidate)preBlock=candidate;
 }
 if(preBlock&&!samples.some(s=>s.snapshot.actions.length===preBlock.length))samples.push({source:'pre-block',thresholds:[],snapshot:makeSnapshot(model,stacks,options,preBlock)});
 // Normalize options to the actual trajectory budget for exact summaries.
 const normalized=samples.map(s=>({...s,snapshot:makeSnapshot(model,stacks,{...options,maxActions},s.snapshot.actions)}));
 return {kind,seed,status:sim.summary().status==='playing'?'policy-stopped':sim.summary().status,metrics:sim.summary(),samples:normalized,missedThresholds:thresholds.slice(t)};
}
