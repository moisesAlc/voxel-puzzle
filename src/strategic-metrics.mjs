// Offline bounded macro graph. Edges are actual simulator action sequences.
// Completeness is ONLY relative to this macro policy, never all game actions.
import {createSimulator} from './gameplay-simulator.mjs';
import {drainMacro,classifyState} from './omniscient-solver.mjs';
import {proveSnapshot} from './cognitive-diagnostic.mjs';
import {orbitCameras} from './spatial-solvability.mjs';
const key=s=>JSON.stringify([s.voxels,s.columns,s.slots,s.camera,s.status,s.options.maxActions-s.counters.actions]);
export function buildStateGraph(p,{activeSlots=4,maxStates=120,maxProofNodes=20000,maxSearchNodes=8}={}){
 if(!Number.isInteger(maxStates)||maxStates<1)throw Error('Invalid graph budget');
 const sim=createSimulator(p.model,p.stacks,{activeSlots,cameras:orbitCameras(p.model,{aspect:.8}),maxActions:10000,cacheEnabled:true});
 const nodes=[],edges=[],index=new Map(),queue=[];let omitted=0;
 function insert(f){const s=f.snapshot(),k=key(s);if(index.has(k))return index.get(k);
  if(nodes.length>=maxStates)return null;
  const id=nodes.length;index.set(k,id);nodes.push({id,status:s.status,remaining:s.voxels.length,selected:s.counters.selections,occupied:s.slots.filter(Boolean).length,classification:'unknown',expanded:false});queue.push({id,sim:f});return id;
 }
 insert(sim);
 for(let cursor=0;cursor<queue.length;cursor++){
  const {id,sim:f}=queue[cursor],n=nodes[id],s=f.snapshot();
  const proof=s.status==='won'?{status:'relaxed-win',nodes:0}:proveSnapshot(s,{maxNodes:maxProofNodes});
  n.proofNodes=proof.nodes;n.classification=s.status==='won'?'recoverable':proof.status==='proven-impossible'?'irreversible':'unknown';
  if(s.status!=='playing'||n.classification==='irreversible'){n.expanded=true;continue;}
  const o=f.observe();let complete=true;
  const candidates=o.legalStacks.map(stack=>({type:'select',stack}));
  if(o.slots.some(Boolean))candidates.push({type:'drain'});
  for(const a of candidates){
   const g=f.fork(),actions=[];
   if(a.type==='select'){if(!g.step(a).ok)throw Error('Illegal edge');actions.push(a);}
   actions.push(...drainMacro(g));
   if(g.summary().remaining===f.summary().remaining&&a.type==='drain')continue;
   const to=insert(g);if(to===null){omitted++;complete=false;}
   edges.push({from:id,to,action:a,actions});
  }n.expanded=complete;
 }
 // Propagate real winning paths backwards; no negative proof from macro exhaustion.
 const incoming=Array.from({length:nodes.length},()=>[]);
 for(const e of edges)if(e.to!==null)incoming[e.to].push(e);
 const wins=nodes.filter(n=>n.status==='won').map(n=>n.id),reachable=new Set(wins),todo=wins.slice();
 for(let i=0;i<todo.length;i++)for(const e of incoming[todo[i]])if(!reachable.has(e.from)){reachable.add(e.from);todo.push(e.from);}
 for(const n of nodes)if(reachable.has(n.id)){if(n.classification==='irreversible')throw Error('Proof contradicted by real path');n.classification='recoverable';}
 return {nodes,edges,root:0,omitted,complete:omitted===0,scope:'select-and-drain macro graph',activeSlots};
}
// Dominators among discovered winning paths. A missing path can invalidate
// a dominator; even complete macro graph does not prove full-game necessity.
export function analyzeGraph(g){
 const {nodes,edges,root}=g,out=nodes.map(()=>[]),pred=nodes.map(()=>[]);
 for(const e of edges){out[e.from].push(e);if(e.to!==null)pred[e.to].push(e.from);}
 const winning=nodes.filter(n=>n.classification==='recoverable').map(n=>n.id),good=new Set(winning);
 const dom=new Map(winning.map(id=>[id,new Set(id===root?[root]:winning)]));
 let changed=true;while(changed){changed=false;for(const id of winning){if(id===root)continue;const ps=pred[id].filter(x=>good.has(x));if(!ps.length)continue;
 const d=new Set([...dom.get(ps[0])].filter(x=>ps.every(p=>dom.get(p).has(x))));d.add(id);
 if(d.size!==dom.get(id).size||[...d].some(x=>!dom.get(id).has(x))){dom.set(id,d);changed=true;}}}
 const goals=nodes.filter(n=>n.status==='won').map(n=>n.id),dominators=goals.length?[...dom.get(goals[0])].filter(x=>x!==root&&!goals.includes(x)&&goals.every(id=>dom.get(id).has(x))):[];
 // Uniform choice among enumerated macro edges, including omitted edges.
 // Cycles are impossible: every retained edge consumes a collector or voxel.
 const ordered=nodes.slice().sort((a,b)=>b.selected-a.selected||a.remaining-b.remaining),bounds=new Map();
 for(const n of ordered){const es=out[n.id];if(n.status==='won')bounds.set(n.id,[1,1]);
 else if(n.classification==='irreversible')bounds.set(n.id,[0,0]);
 else if(!es.length)bounds.set(n.id,[0,1]);
 else{const values=es.map(e=>e.to===null?[0,1]:(bounds.get(e.to)??[0,1]));bounds.set(n.id,[0,1].map(i=>values.reduce((s,v)=>s+v[i],0)/es.length));}}
 const [lo,hi]=bounds.get(root),counts={recoverable:0,irreversible:0,unknown:0};for(const n of nodes)counts[n.classification]++;
 const critical=nodes.filter(n=>{const es=out[n.id];return es.some(e=>e.to!==null&&nodes[e.to].classification==='recoverable')&&es.some(e=>e.to!==null&&nodes[e.to].classification==='irreversible');}).map(n=>n.id);
 return {states:nodes.length,edges:edges.length,omitted:g.omitted,complete:g.complete,counts,critical,dominators,dominatorScope:g.complete?'complete macro graph':'sampled winning paths',deadlockDensity:counts.irreversible/nodes.length,unknownFraction:counts.unknown/nodes.length,winProbabilityBounds:[lo,hi],solutionInformationBits:[hi>0?-Math.log2(hi):null,lo>0?-Math.log2(lo):null],informationScope:'uniform macro actions; null means unbounded',convergentStates:pred.filter(p=>p.length>1).length};
}
export function minimumSlots(p,{maxProofNodes=50000,maxSearchNodes=20,reference=null}={}){
 const rows=[];
 for(let activeSlots=2;activeSlots<=6;activeSlots++){
  const sim=createSimulator(p.model,p.stacks,{activeSlots,maxActions:10000,cacheEnabled:true});
  const r=classifyState(sim.snapshot(),{maxProofNodes,maxSearchNodes,witness:reference?.activeSlots===activeSlots?reference.actions:null});
  rows.push({slots:activeSlots,status:r.status,proofNodes:r.proofNodes,searchNodes:r.searchNodes,witness:r.witness??null});
 }
 const upper=rows.find(r=>r.status==='recoverable')?.slots??null;
 let lower=2;while(rows.find(r=>r.slots===lower)?.status==='irreversible')lower++;
 return {testedRange:[2,6],lower,upper,exact:upper!==null&&lower===upper,slackAtFour:upper!==null&&lower===upper&&upper<=4?4-upper:null,rows};
}
// Diagnostic wait-for graph, not a deadlock proof. Color dependencies
// represent all adjacent blockers of currently enclosed voxels (OR options).
export function dependencyGraph(s){
 const at=new Map(s.voxels.map(v=>[v.slice(0,3).join(','),v[3]])),dirs=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]],edges=[];
 const add=(from,to,kind)=>edges.push({from,to,kind});
 const active=s.slots.filter(Boolean);
 if(active.length>=s.options.activeSlots)for(const q of active)add('slot','color:'+q.c,'occupied-by');
 for(const [i,p] of s.columns.entries())for(let j=0;j<p.length;j++){
  const k='collector:'+i+':'+j;add('color:'+p[j].c,k,'possible-collector');add(k,'slot','requires-slot');if(j)add(k,'collector:'+i+':'+(j-1),'fifo-prefix');
 }
 for(const [x,y,z,c] of s.voxels){const ns=dirs.map(([a,b,d])=>at.get([x+a,y+b,z+d].join(',')));if(ns.every(v=>v!==undefined))for(const v of new Set(ns))add('color:'+c,'color:'+v,'possible-exposure-blocker');}
 const unique=[...new Map(edges.map(e=>[JSON.stringify(e),e])).values()],vertices=[...new Set(unique.flatMap(e=>[e.from,e.to]))];
 const adj=new Map(vertices.map(v=>[v,unique.filter(e=>e.from===v).map(e=>e.to)]));
 function reach(v){const seen=new Set([v]),q=[v];for(let i=0;i<q.length;i++)for(const w of adj.get(q[i]))if(!seen.has(w)){seen.add(w);q.push(w);}return seen;}
 const reachability=new Map(vertices.map(v=>[v,reach(v)])),used=new Set(),cycles=[];
 for(const v of vertices){if(used.has(v))continue;const group=vertices.filter(w=>reachability.get(v).has(w)&&reachability.get(w).has(v));for(const w of group)used.add(w);if(group.length>1||adj.get(v).includes(v))cycles.push(group);}
 return {vertices,edges:unique,cycles,scope:'possible dependencies, not mandatory landmarks or proof'};
}
