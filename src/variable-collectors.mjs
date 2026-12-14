// GP-01.1a: opt-in generator, independent of the live game.
export const PROFILES=Object.freeze(Object.fromEntries(Object.entries({
  easy:[65,30,5],normal:[30,55,15],hard:[20,40,40],expert:[15,25,60]
}).map(([k,v])=>[k,Object.freeze(v)])));
const DIRECTIONS=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
const key=(x,y,z)=>x+','+y+','+z;
function cells(model){
  if(!Array.isArray(model?.colors)||!model.colors.length||!Array.isArray(model.voxels)||!model.voxels.length)throw Error('Invalid model');
  const map=new Map();
  for(const v of model.voxels){
    if(!Array.isArray(v)||v.length!==4||!v.every(Number.isSafeInteger)||v[3]<0||v[3]>=model.colors.length)throw Error('Invalid voxel');
    const [x,y,z,c]=v,k=key(x,y,z);
    if(map.has(k))throw Error('Duplicate voxel');
    map.set(k,{x,y,z,c});
  }
  return map;
}
const exposed=(v,map)=>DIRECTIONS.some(([x,y,z])=>!map.has(key(v.x+x,v.y+y,v.z+z)));
function peel(map,c,limit){
  let n=0;
  while(n<limit){
    let found=false;
    for(const [k,v] of map)if(v.c===c&&exposed(v,map)){map.delete(k);n++;found=true;break;}
    if(!found)break;
  }
  return n;
}
function randomGenerator(seed){
  if(!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff)throw Error('Invalid seed');
  let state=seed>>>0;
  return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
}
export function generateVariableQueue(model,{profile='normal',seed=1}={}){
  if(!Object.hasOwn(PROFILES,profile))throw Error('Unknown profile');
  const weights=PROFILES[profile],random=randomGenerator(seed),map=cells(model),queue=[];
  while(map.size){
    const counts=model.colors.map(()=>0);
    for(const v of map.values())if(exposed(v,map))counts[v.c]++;
    const c=counts.indexOf(Math.max(...counts)),r=random()*100;
    const target=r<weights[0]?5:r<weights[0]+weights[1]?10:20;
    const n=peel(map,c,target);
    if(!n)throw Error('No exposed voxel');
    queue.push({c,n});
  }
  return queue;
}
// GP-01.1b: independent replay of the real game's first-collector strategy.
// Each step takes queue[0], uses one of five slots, and drains it before continuing.
export function validateQueue(model,queue){
  const remaining=cells(model);
  if(!Array.isArray(queue))return {ok:false,reason:'Invalid queue'};
  const totals=model.colors.map(()=>0),assigned=model.colors.map(()=>0);
  for(const v of remaining.values())totals[v.c]++;
  for(const q of queue){
    if(!q||!Number.isInteger(q.c)||q.c<0||q.c>=totals.length||!Number.isInteger(q.n)||q.n<1||q.n>20)return {ok:false,reason:'Invalid collector'};
    assigned[q.c]+=q.n;
  }
  if(totals.some((n,i)=>n!==assigned[i]))return {ok:false,reason:'Color capacity mismatch'};
  let collected=0;
  for(let i=0;i<queue.length;i++){
    const {c,n}=queue[i];
    for(let j=0;j<n;j++){
      // Deliberately separate replay implementation; same insertion order as game.js.
      const v=[...remaining.values()].find(v=>v.c===c&&DIRECTIONS.some(([dx,dy,dz])=>!remaining.has(key(v.x+dx,v.y+dy,v.z+dz))));
      if(!v)return {ok:false,reason:'Collector blocked',index:i,collected};
      remaining.delete(key(v.x,v.y,v.z));collected++;
    }
  }
  return {ok:remaining.size===0,collected,remaining:remaining.size,collectors:queue.length,maxOccupiedSlots:queue.length?1:0};
}
