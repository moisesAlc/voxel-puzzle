// Offline omniscient analyzer. Never import from player policy or browser entry.
// Sound negative certificates use the existing optimistic geometric relaxation.
// Positive certificates require a real simulator replay, not a relaxed win.
import {restoreFullSnapshot,createSimulator} from './gameplay-simulator.mjs';
import {proveSnapshot} from './cognitive-diagnostic.mjs';
const key=s=>JSON.stringify([s.voxels,s.columns,s.slots,s.camera,s.status,s.options.maxActions-s.counters.actions]);
const semantic=s=>JSON.stringify([s.voxels,s.columns,s.slots,s.camera]);
const terminal=s=>s.status!=='playing';
function replay(s,actions){const sim=restoreFullSnapshot(s);for(const a of actions)if(!sim.step(a).ok)return false;return sim.summary().status==='won';}
// A practical macro search: select and drain across sampled cameras, or
// rotate/tick before selecting. It is incomplete, so failure is UNKNOWN.
export function drainMacro(sim){
 const actions=[];let idle=0;const n=sim.observe().cameraCount;
 while(sim.summary().status==='playing'&&sim.observe().slots.some(Boolean)&&idle<n){
  const a={type:'tick'},r=sim.step(a);if(!r.ok)break;actions.push(a);
  if(r.launches.length){idle=0;continue;}
  idle++;if(idle<n){const b={type:'rotate',camera:(sim.observe().camera+1)%n};if(!sim.step(b).ok)break;actions.push(b);}
 }
 return actions;
}
export function classifyState(snapshot,{maxProofNodes=50000,maxSearchNodes=40,witness=null}={}){
 if(!Number.isInteger(maxProofNodes)||maxProofNodes<1||!Number.isInteger(maxSearchNodes)||maxSearchNodes<0)throw Error('Invalid budget');
 if(snapshot.status==='won')return {status:'recoverable',witness:[],proofNodes:0,searchNodes:0};
 if(witness&&replay(snapshot,witness))return {status:'recoverable',witness,proofNodes:0,searchNodes:0};
 const proof=proveSnapshot(snapshot,{maxNodes:maxProofNodes});
 if(proof.status==='proven-impossible')return {status:'irreversible',proof,proofNodes:proof.nodes,searchNodes:0};
 if(terminal(snapshot))return {status:'unknown',reason:snapshot.status,proof,proofNodes:proof.nodes,searchNodes:0};
 let searchNodes=0;const seen=new Set();
 function visit(s){
  if(s.status==='won')return [];
  if(terminal(s)||searchNodes>=maxSearchNodes||seen.has(key(s)))return null;
  seen.add(key(s));searchNodes++;
  const root=restoreFullSnapshot(s),o=root.observe();
  // Prefer collector with observed supply, but auditor may inspect full tails.
  const supply=new Map();for(const v of s.voxels)supply.set(v[3],(supply.get(v[3])||0)+1);
  const piles=o.legalStacks.slice().sort((a,b)=>(supply.get(s.columns[b][0].c)||0)-(supply.get(s.columns[a][0].c)||0));
  for(const i of piles){
   const f=root.fork(),a={type:'select',stack:i};if(!f.step(a).ok)continue;
   const actions=[a,...drainMacro(f)],suffix=visit(f.snapshot());
   if(suffix!==null)return [...actions,...suffix];
   if(searchNodes>=maxSearchNodes)break;
  }
  // Permit collection before further commitment. Never equate macro failure
  // with proof; arbitrary interleavings are not exhaustively enumerated.
  if(searchNodes<maxSearchNodes&&o.slots.some(Boolean)){
   const f=root.fork(),actions=drainMacro(f);
   if(semantic(f.snapshot())!==semantic(s)){const suffix=visit(f.snapshot());if(suffix!==null)return [...actions,...suffix];}
  }
  return null;
 }
 const path=visit(snapshot);
 if(path!==null&&replay(snapshot,path))return {status:'recoverable',witness:path,proof,proofNodes:proof.nodes,searchNodes};
 return {status:'unknown',reason:'No verified witness within macro search',proof,proofNodes:proof.nodes,searchNodes};
}
// Analyze every legal collector selection along a certified winning path.
// Exact branch state immediately after selection; no forced draining in
// the negative proof. Reference suffix is a positive witness for chosen edge.
export function analyzeStrategy(p,certificate,{maxProofNodes=50000,maxSearchNodes=20,maxTreeNodes=24,treeDepth=2}={}){
 if(!Number.isInteger(maxTreeNodes)||maxTreeNodes<1||!Number.isInteger(treeDepth)||treeDepth<0)throw Error('Invalid tree budget');
 const opts={activeSlots:certificate.activeSlots,cameras:certificate.cameras,minSamples:certificate.minSamples??3,maxActions:10000,cacheEnabled:true};
 const sim=createSimulator(p.model,p.stacks,opts),actions=certificate.actions;
 if(!replay(sim.snapshot(),actions))throw Error('Invalid reference certificate');
 const decisions=[];let treeNodes=0;
 function branches(root,chosen,suffix,depth){
  const out=[];
  for(const pile of root.observe().legalStacks){
   const f=root.fork();if(!f.step({type:'select',stack:pile}).ok)throw Error('Invalid branch');
   const s=f.snapshot(),result=classifyState(s,{maxProofNodes,maxSearchNodes,witness:pile===chosen?suffix:null});
   const {witness,...evidence}=result;
   const edge={pile,status:result.status,evidence,witness:witness??null,children:[]};
   if(depth>0&&pile!==chosen&&result.status==='recoverable'&&treeNodes<maxTreeNodes){
    // Subtree along the certified recovery, at its next selection.
    const next=witness.findIndex(a=>a.type==='select');
    if(next>=0){const g=f.fork();for(const a of witness.slice(0,next))if(!g.step(a).ok)throw Error('Invalid subtree prefix');
     treeNodes++;edge.children=branches(g,witness[next].stack,witness.slice(next+1),depth-1);}
   }
   out.push(edge);
  }
  return out;
 }
 for(let i=0;i<actions.length;i++){
  const a=actions[i];
  if(a.type==='select'){
   const o=sim.observe(),s=sim.summary(),alternatives=branches(sim,a.stack,actions.slice(i+1),treeDepth);
   const counts={recoverable:0,irreversible:0,unknown:0};for(const e of alternatives)counts[e.status]++;
   decisions.push({selection:s.selections+1,actionIndex:i+1,remaining:o.remaining,collectedFraction:s.collectionFraction,occupied:o.slots.filter(Boolean).length,chosen:a.stack,counts,dilemma:counts.recoverable>0&&counts.irreversible>0,alternatives});
  }
  if(!sim.step(a).ok)throw Error('Reference divergence');
 }
 const critical=decisions.filter(d=>d.dilemma),n=decisions.length;
 const phases=[0,0,0];for(const d of critical)phases[Math.min(2,Math.floor(d.collectedFraction*3))]++;
 const gaps=critical.slice(1).map((d,i)=>d.selection-critical[i].selection);
 const totals={recoverable:0,irreversible:0,unknown:0};for(const d of decisions)for(const k of Object.keys(totals))totals[k]+=d.counts[k];
 const total=Object.values(totals).reduce((a,b)=>a+b,0);
 return {status:'recoverable',decisions,metrics:{selections:n,criticalDecisions:critical.length,criticalDensity:n?critical.length/n:0,criticalSelections:critical.map(d=>d.selection),criticalPhases:phases,distributedPhases:phases.filter(Boolean).length,criticalSpan:critical.length>1?critical.at(-1).selection-critical[0].selection:0,meanCriticalGap:gaps.length?gaps.reduce((a,b)=>a+b,0)/gaps.length:0,totals,unknownFraction:total?totals.unknown/total:0,peakSlots:sim.summary().maxOccupied,treeNodes,treeDepthLimit:treeDepth,treeNodeLimit:maxTreeNodes}};
}
