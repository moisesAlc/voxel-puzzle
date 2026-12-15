// GP-13.8.4.5f: controlled simplifications of the certified P02 trap.
import {p02Fixture,verifyP02Win} from './micro-p02.mjs';
import {progressionReplay} from './strategic-progression.mjs';
import {relaxedReachability} from './dilemma-analysis.mjs';
export const DESCENDING=Object.freeze({
 n1:{label:'N1 · Capacidade e reserva',count:67,skill:'Uma escolha de capacidade diferente e uma reserva de espaço.',a:3,decoys:[0,2,3],expected:0.21875},
 n2:{label:'N2 · Antecipação',count:67,skill:'Observe os próximos coletores e conserve um espaço.',a:3,decoys:[2,2,3],expected:0.4375},
 n3:{label:'N3 · Pressão',count:67,skill:'A capacidade menor não elimina as dependências futuras.',a:1,decoys:[0,2,3],expected:0.75},
 n4:{label:'N4 · Escolhas equivalentes',count:67,skill:'Capacidades iguais, consequências distintas.',a:2,decoys:[1,2,3],expected:0.8125}
});
const q=(c,n)=>({c,n});
export function descendingFixture(kind,seed=1){
 const p=p02Fixture(seed);
 if(kind==='p02')return {...p,kind,order:[0,0,0,0,0,0,1,1,2,3]};
 const d=DESCENDING[kind];if(!d)throw Error('Unknown variant');
 p.model={...p.model,id:'p02-'+kind+'-v1',name:d.label};
 p.stacks=[[q(1,d.a),q(2,1),q(2,1),q(0,20),q(0,20),q(0,18)],[q(1,4-d.a)],[],[]];
 for(const i of d.decoys)p.stacks[i].unshift(q(3,1));
 return {...p,kind,order:p.stacks.flatMap((s,i)=>s.map(()=>i))};
}
// Exact enumeration of the pre-shell selection abstraction: after each
// selection all currently exposed non-shell supply is immediately collected.
// Uniform choice among nonempty piles. Stop at gate access or full blocked slots.
// Does not model camera, concurrent clicks, or all post-gate outcomes.
export function preGate(p,{activeSlots=4,first=null}={}){
 const memo=new Map();
 function walk(offsets,occupied,supply){
  if(occupied===activeSlots)return {risk:1,loss:[],gate:null,peak:occupied};
  const key=JSON.stringify([offsets,occupied,supply]);if(memo.has(key))return memo.get(key);
  const children=p.stacks.flatMap((s,i)=>{
   const t=s[offsets[i]];if(!t)return [];
   if(t.c===0)return [{i,risk:0,loss:null,gate:[],peak:occupied+1}];
   const o=offsets.slice();o[i]++;const a=supply.slice(),n=Math.min(a[t.c],t.n);a[t.c]-=n;
   return [{i,...walk(o,occupied+Number(n<t.n),a)}];
  });
  if(!children.length)throw Error('Missing gate');
  const l=children.find(c=>c.loss!==null),g=children.find(c=>c.gate!==null);
  const r={risk:children.reduce((s,c)=>s+c.risk,0)/children.length,loss:l?[l.i,...l.loss]:null,gate:g?[g.i,...g.gate]:null,peak:Math.max(occupied,...children.map(c=>c.peak))};memo.set(key,r);return r;
 }
 const offsets=[0,0,0,0],supply=[0,1,0,3];
 if(first===null)return walk(offsets,0,supply);
 const t=p.stacks[first][0];if(!t)throw Error('Invalid first');
 offsets[first]++;const n=Math.min(supply[t.c],t.n);supply[t.c]-=n;
 const r=walk(offsets,Number(n<t.n),supply);
 return {...r,loss:r.loss===null?null:[first,...r.loss],gate:r.gate===null?null:[first,...r.gate]};
}
export function buildDescending(kind,{seed=1,activeSlots=4,aspect=.8}={}){
 const p=descendingFixture(kind,seed),certificate=progressionReplay(p,p.order,{activeSlots,aspect});
 if(!certificate.ok||!verifyP02Win(p,certificate))return {ok:false,reason:'Winning replay failed'};
 const shape=preGate(p);
 if(kind!=='p02'&&Math.abs(shape.risk-DESCENDING[kind].expected)>1e-12)return {ok:false,reason:'Unexpected pre-gate risk'};
 const loss=progressionReplay(p,shape.loss,{activeSlots:4,aspect});
 if(loss.metrics.status!=='blocked')return {ok:false,reason:'Losing replay failed'};
 return {ok:true,...p,certificate,shape,losingWitness:loss.actions,losingMetrics:loss.metrics};
}
export function analyzeDescending(p,{activeSlots=4,aspect=.8}={}){
 const shape=preGate(p,{activeSlots});
 const choices=p.stacks.map((s,first)=>{
  const local=preGate(p,{activeSlots,first});
  // Build a concrete winning order from gate path, then finish remaining piles.
  let witness=null;
  if(local.gate){const used=[0,0,0,0];for(const i of local.gate)used[i]++;
   const order=[...local.gate,...p.stacks.flatMap((col,i)=>col.slice(used[i]).map(()=>i))];
   const r=progressionReplay(p,order,{activeSlots,aspect});if(r.ok&&verifyP02Win(p,r))witness=r.metrics;
  }
  const relaxed=witness?null:relaxedReachability(p.model,p.stacks,{activeSlots,first,maxNodes:50000});
  return {first,collector:s[0],preGateRisk:local.risk,status:witness?'recoverable':relaxed.status==='proven-impossible'?'irreversible':'unknown',relaxed,witness};
 });
 return {kind:p.kind,activeSlots,preGateRisk:shape.risk,peakBeforeGate:shape.peak,choices};
}
