// GP-13.8.4.5c: optimistic exposure relaxation plus real replay.
import {createSimulator} from './gameplay-simulator.mjs';
const dirs=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
// Relaxation permits any exposed matching voxel, any order, any camera,
// and immediate arrival. Exhaustion proves no solution in this superset.
// A relaxed win alone is NOT a real winning certificate.
export function relaxedReachability(model,stacks,{activeSlots=4,first=null,maxNodes=50000}={}){
 if(!Number.isInteger(activeSlots)||activeSlots<4||activeSlots>6)throw Error('Invalid capacity');
 const v=model.voxels,ids=new Map(v.map((p,i)=>[p.slice(0,3).join(','),i]));
 const neighbors=v.map(([x,y,z])=>dirs.map(([a,b,c])=>ids.get([x+a,y+b,z+c].join(','))));
 const all=(1n<<BigInt(v.length))-1n,bit=i=>1n<<BigInt(i);
 const seen=new Set();let nodes=0,cut=false;
 function dfs(mask,offsets,slots){
  if(!mask)return true;
  const key=mask.toString(36)+'|'+offsets.join(',')+'|'+slots.map(q=>q.c+':'+q.n).sort().join(',');
  if(seen.has(key))return false;
  if(nodes>=maxNodes){cut=true;return false;}nodes++;seen.add(key);
  for(let i=0;i<v.length;i++)if((mask&bit(i))&&neighbors[i].some(j=>j===undefined||!(mask&bit(j)))){
   for(let j=0;j<slots.length;j++)if(slots[j].c===v[i][3]){
    const next=slots.map(q=>({...q}));if(--next[j].n===0)next.splice(j,1);
    if(dfs(mask^bit(i),offsets,next))return true;
   }
  }
  if(slots.length<activeSlots)for(let p=0;p<4;p++){const q=stacks[p][offsets[p]];if(q){const next=offsets.slice();next[p]++;if(dfs(mask,next,[...slots,q]))return true;}}
  return false;
 }
 const offsets=[0,0,0,0],slots=[];
 if(first!==null){if(!stacks[first]?.length)throw Error('Invalid first pile');offsets[first]++;slots.push(stacks[first][0]);}
 const win=dfs(all,offsets,slots);
 return {status:win?'relaxed-win':cut?'unknown':'proven-impossible',nodes,cut};
}
// Find a real recovery by replaying a legal sequence, with a forced first
// collector, then drain it using sampled views and follow reference order
// with exactly one occurrence removed. No hidden-state policy claim.
export function replayReordered(model,stacks,certificate,first,{activeSlots=4}={}){
 const sim=createSimulator(model,stacks,{cameras:certificate.cameras,minSamples:certificate.minSamples,activeSlots,maxActions:10000,cacheEnabled:true});
 const order=certificate.actions.filter(a=>a.type==='select').map(a=>a.stack),i=order.indexOf(first);
 if(i<0)return {ok:false,reason:'Missing pile'};
 order.splice(i,1);order.unshift(first);
 const actions=[];
 function step(a){const r=sim.step(a);if(r.ok)actions.push(a);return r;}
 for(const stack of order){
  if(!step({type:'select',stack}).ok)return {ok:false,reason:'Selection failed'};
  while(sim.snapshot().slots.some(Boolean)){
   let r=step({type:'tick'});
   if(!r.ok)return {ok:false,reason:'Terminal'};
   if(r.launches.length)continue;
   let found=false;
   for(let j=1;j<certificate.cameras.length;j++){
    const camera=(sim.snapshot().camera+1)%certificate.cameras.length;
    if(!step({type:'rotate',camera}).ok)break;
    r=step({type:'tick'});if(r.ok&&r.launches.length){found=true;break;}
   }
   if(!found)return {ok:false,reason:'No sampled recovery'};
  }
 }
 return {ok:sim.summary().status==='won',actions,metrics:sim.summary()};
}
export function analyzeFirstChoices(puzzle,{activeSlots=4,maxNodes=50000}={}){
 const {model,stacks,certificate}=puzzle;
 return stacks.flatMap((s,first)=>{if(!s.length)return [];
  const recovery=replayReordered(model,stacks,certificate,first,{activeSlots});
  if(recovery.ok)return [{first,collector:s[0],status:'recoverable',witness:recovery.actions}];
  const relaxation=relaxedReachability(model,stacks,{activeSlots,first,maxNodes});
  return [{first,collector:s[0],status:relaxation.status==='proven-impossible'?'irreversible':'unknown',relaxation}];
 });
}
