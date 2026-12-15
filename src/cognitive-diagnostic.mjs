// Offline auditor only. Never imported into a player policy.
import {createSimulator} from './gameplay-simulator.mjs';
import {cognitiveAgent} from './cognitive-agents.mjs';
import {recoverableAgent} from './cognitive-recoverable.mjs';
import {mentalAgent} from './cognitive-mental.mjs';
const dirs=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
// Strong relaxation: any geometrically exposed matching voxel, arbitrary
// collection order, instant arrival, no camera/action budget. Exhaustive
// failure is proof under these rules; success is NOT an actual witness.
export function proveSnapshot(s,{maxNodes=50000}={}){
 if(!Number.isInteger(maxNodes)||maxNodes<1)throw Error('budget');
 const v=s.voxels,stacks=s.columns,limit=s.options.activeSlots;
 if(s.slots.some(q=>q?.pending>0))return {status:'unknown',reason:'pending arrivals',nodes:0};
 const ids=new Map(v.map((p,i)=>[p.slice(0,3).join(','),i])),bit=i=>1n<<BigInt(i);
 const neighbors=v.map(([x,y,z])=>dirs.map(([a,b,c])=>ids.get([x+a,y+b,z+c].join(','))));
 const seen=new Set();let nodes=0,cut=false;
 function dfs(mask,offsets,slots){
  if(!mask)return true;
  const key=mask.toString(36)+'|'+offsets.join(',')+'|'+slots.map(q=>q.c+':'+q.n).sort().join(',');
  if(seen.has(key))return false;if(nodes>=maxNodes){cut=true;return false;}nodes++;seen.add(key);
  for(let i=0;i<v.length;i++)if((mask&bit(i))&&neighbors[i].some(j=>j===undefined||!(mask&bit(j))))for(let j=0;j<slots.length;j++)if(slots[j].c===v[i][3]){
   const q=slots.map(x=>({...x}));if(--q[j].n===0)q.splice(j,1);if(dfs(mask^bit(i),offsets,q))return true;
  }
  if(slots.length<limit)for(let i=0;i<stacks.length;i++){const q=stacks[i][offsets[i]];if(q){const next=offsets.slice();next[i]++;if(dfs(mask,next,[...slots,{c:q.c,n:q.n}]))return true;}}
  return false;
 }
 const win=dfs((1n<<BigInt(v.length))-1n,stacks.map(()=>0),s.slots.filter(Boolean).map(q=>({c:q.c,n:q.n})));
 return {status:win?'relaxed-win':cut?'unknown':'proven-impossible',nodes,cut};
}
function counts(v){const m={};for(const c of v)m[c]=(m[c]||0)+1;return m;}
export function inspectEvidence(s,o,trace){
 const known=new Set(trace?.known?.map(([id])=>id)??trace?.seen?.map(v=>v.id)??o.visible.map(v=>v.id));
 const hidden=s.voxels.filter(v=>!known.has(v.slice(0,3).join(',')));
 const tail=s.columns.map(q=>q.slice(3));
 const actual=new Map(s.voxels.map(v=>[v.slice(0,3).join(','),v[3]]));
 const worlds=(trace?.worlds??[]).map(w=>({name:w.name,candidates:w.cells.length,realCells:w.cells.filter(f=>actual.has(f.id)).length,correctColors:w.cells.filter(f=>actual.get(f.id)===f.c).length,neighborColors:counts(w.cells.flatMap(f=>f.neighbors.map(n=>n.c)))}));
 return {knownCount:known.size,hiddenColors:counts(hidden.map(v=>v[3])),hiddenCollectors:tail,worlds,visibleDemand:o.stacks.flat(),active:o.slots.filter(Boolean)};
}
export function auditRun(p,{version='original',h=0,perm=[0,1,2,3],maxNodes=50000,certificate=null}={}){
 const sim=createSimulator(p.model,perm.map(i=>p.stacks[i]),{activeSlots:4,maxActions:10000,cacheEnabled:true,...(certificate?{cameras:certificate.cameras}:{})});
 let trace=null;const onDecision=t=>{trace=t;};
 const policy=version==='original'?cognitiveAgent('h'+h,{onDecision}):version==='recoverable'?recoverableAgent(h,{onDecision}):version==='mental'?mentalAgent(h,{onDecision}):null;
 let cursor=0,firstProven=null,firstProvenAction=null,priorUncertain=false;const decisions=[],proofs=[],actions=[];
 while(sim.summary().status==='playing'){
  const o=sim.observe();trace=null;
  const action=certificate?certificate.actions[cursor++]:policy(o);
  if(!action){sim.stop();break;}
  const before=sim.summary(),s=action.type==='select'?sim.snapshot():null;
  // Audit all actions until the first proof: exact prefix snapshots. Rotations
  // do not affect relaxed reachability, so only selections and productive ticks.
  let record=null;
  if(s){
   const alternatives=o.legalStacks.map(i=>{const fork=sim.fork();const result=fork.step({type:'select',stack:i});return {pile:i,semanticPile:perm[i],proof:result.ok?proveSnapshot(fork.snapshot(),{maxNodes}):{status:'unknown'}};});
   record={actionIndex:before.actions+1,selection:before.selections+1,chosen:action.stack,semanticPile:perm[action.stack],observation:o,trace,evidence:inspectEvidence(s,o,trace),alternatives};
   decisions.push(record);
  }
  const r=sim.step(action);if(!r.ok)throw Error(r.reason);actions.push(action);
  if(!firstProvenAction&&(s||r.launches.length)){
   const proof=record?record.alternatives.find(a=>a.pile===action.stack).proof:proveSnapshot(sim.snapshot(),{maxNodes});
   proofs.push({actionIndex:before.actions+1,type:action.type,proof});
   if(proof.status==='unknown'||proof.status==='relaxed-win')priorUncertain=true;
   if(proof.status==='proven-impossible'){firstProvenAction={actionIndex:before.actions+1,type:action.type,selection:before.selections+Number(!!s),priorNotCertified:priorUncertain,proof};}
  }
  if(record){record.actual=sim.summary();const chosen=record.alternatives.find(a=>a.pile===action.stack);
   if(!firstProven&&chosen.proof.status==='proven-impossible')firstProven={selection:record.selection,actionIndex:record.actionIndex,semanticPile:record.semanticPile,proof:chosen.proof};}
 }
 return {version,h,perm,metrics:sim.summary(),firstProven,firstProvenAction,decisions,proofs,actions};
}
