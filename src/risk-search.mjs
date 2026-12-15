// GP-13.8.4.1 — risk-prioritized bounded DFS, offline only.
import {restoreSnapshot,searchSelectionBlocks} from './critical-decisions.mjs';
import {performance} from 'node:perf_hooks';
const positive=n=>Number.isSafeInteger(n)&&n>0;
const nonnegative=n=>Number.isSafeInteger(n)&&n>=0;
// Selection-only continuation: geometry/camera are constant within one search.
// Ordered slots and full pile offsets define exact future gameplay state.
// Do not sort slots: collection order matters in other search domains.
export function selectionStateKey(o,offsets){
 return JSON.stringify([o.camera,o.remaining,o.slots,offsets,o.status]);
}
export function riskOrder(o){
 const counts=new Map(),demand=new Map();
 for(const v of o.visible)counts.set(v.c,(counts.get(v.c)||0)+1);
 for(const q of o.slots)if(q)demand.set(q.c,(demand.get(q.c)||0)+q.n);
 return o.legalStacks.map(stack=>{
  const q=o.stacks[stack][0],available=Math.max(0,(counts.get(q.c)||0)-(demand.get(q.c)||0));
  return {stack,score:1-Math.min(1,available/q.n),available};
 }).sort((a,b)=>b.score-a.score||a.available-b.available||a.stack-b.stack).map(x=>x.stack);
}
export function searchRiskBlocks(snapshot,{maxDepth=5,initialNodes=24,maxNodes=256,adaptive=true,deduplicate=true}={}){
 if(!nonnegative(maxDepth)||!positive(initialNodes)||!positive(maxNodes)||initialNodes>maxNodes)throw Error('Invalid search bounds');
 const start=performance.now(),root=restoreSnapshot(snapshot),seen=new Set();
 let budget=initialNodes,nodes=0,duplicates=0,expansions=0,replaySteps=snapshot.actions.length,restores=1,maxReachedDepth=0,depthCutoffs=0,extensions=0;
 const frontier=[{path:[],offsets:[0,0,0,0]}];
 let found=null,metrics=null;
 while(frontier.length){
  if(nodes>=budget){
   if(!adaptive||budget>=maxNodes)break;
   budget=Math.min(maxNodes,budget*2);extensions++;
  }
  const {path,offsets}=frontier.pop();
  const sim=path.length?restoreSnapshot(snapshot):root;
  if(path.length){restores++;replaySteps+=snapshot.actions.length;}
  for(const a of path){if(!sim.step(a).ok)throw Error('Illegal DFS continuation');replaySteps++;}
  nodes++;maxReachedDepth=Math.max(maxReachedDepth,path.length);
  const m=sim.summary();
  if(m.status==='blocked'){found=path;metrics=m;break;}
  if(m.status!=='playing')continue;
  if(path.length>=maxDepth){depthCutoffs++;continue;}
  const o=sim.observe(),key=selectionStateKey(o,offsets);
  if(deduplicate&&seen.has(key)){duplicates++;continue;}
  seen.add(key);expansions++;
  // Push reverse priority to explore highest-risk choice first.
  for(const stack of riskOrder(o).reverse()){
   const next=offsets.slice();next[stack]++;
   frontier.push({path:[...path,{type:'select',stack}],offsets:next});
  }
 }
 return {found:found!==null,path:found,metrics,nodes,duplicates,expansions,restores,replaySteps,maxReachedDepth,depthCutoffs,extensions,budget,frontierRemaining:frontier.length,elapsedMs:performance.now()-start,reason:found!==null?'verified-block':frontier.length?'node-budget':depthCutoffs?'depth-limit':'selection-frontier-exhausted'};
}
export function verifyBlockWitness(snapshot,path){
 if(!Array.isArray(path))return false;
 const sim=restoreSnapshot(snapshot);
 for(const a of path)if(!sim.step(a).ok)return false;
 return sim.summary().status==='blocked';
}
export function compareBlockSearch(snapshot,{maxDepth=5,initialNodes=24,maxNodes=256}={}){
 const start=performance.now();
 const baseline=searchSelectionBlocks(snapshot,{maxDepth,maxNodes:initialNodes});
 const bfs={...baseline,elapsedMs:performance.now()-start};
 const fixed=searchRiskBlocks(snapshot,{maxDepth,initialNodes,maxNodes:initialNodes,adaptive:false});
 const adaptive=searchRiskBlocks(snapshot,{maxDepth,initialNodes,maxNodes,adaptive:true});
 for(const r of [bfs,fixed,adaptive])if(r.found&&!verifyBlockWitness(snapshot,r.path))throw Error('False positive block witness');
 return {bfs,fixed,adaptive};
}
