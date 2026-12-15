// GP-13.9: observation-only cognitive policies. No simulator or hidden model.
const add=(m,c,n)=>m.set(c,(m.get(c)||0)+n);
export function observedSupply(o,seen=[]){const ids=new Map();for(const v of [...seen,...o.visible])ids.set(v.id,v.c);const m=new Map();for(const c of ids.values())add(m,c,1);return m;}
export function previewState(o,seen=[]){
 const supply=observedSupply(o,seen),pending=o.slots.filter(Boolean).map(q=>({...q}));
 for(const q of pending){const n=Math.min(q.n,supply.get(q.c)||0);q.n-=n;add(supply,q.c,-n);}
 return {supply,slots:pending.filter(q=>q.n>0),stacks:o.stacks.map(s=>s.map(q=>({...q}))),limit:o.activeSlots,unknown:0};
}
// Frozen observed supply: no invented newly exposed voxels or fourth preview.
export function previewSelect(s,i){
 if(s.slots.length>=s.limit||!s.stacks[i]?.length)return null;
 const stacks=s.stacks.map(x=>x.slice()),q=stacks[i].shift(),supply=new Map(s.supply),n=Math.min(q.n,supply.get(q.c)||0);
 add(supply,q.c,-n);const slots=s.slots.map(q=>({...q}));if(n<q.n)slots.push({c:q.c,n:q.n-n});
 return {...s,stacks,supply,slots,collected:n,finished:Number(n===q.n),unknown:s.unknown+Number(!stacks[i].length)};
}
const key=(s,d)=>JSON.stringify([d,[...s.supply].sort((a,b)=>a[0]-b[0]),s.slots.map(q=>[q.c,q.n]).sort(),s.stacks,s.unknown]);
function value(s){return 8*(s.limit-s.slots.length)-25*Number(s.slots.length===s.limit)-s.slots.reduce((a,q)=>a+q.n,0)*.15;}
export function planPreview(o,{horizon=0,seen=[],maxNodes=4096}={}){
 if(!Number.isInteger(horizon)||horizon<0||horizon>5||!Number.isInteger(maxNodes)||maxNodes<1)throw Error('Invalid planning budget');
 const root=previewState(o,seen);let nodes=0,hits=0,cut=false;
 // Equal budget per root, no advantage from traversal order.
 const candidates=[];const roots=o.legalStacks.slice(),budget=Math.max(1,Math.floor(maxNodes/Math.max(1,roots.length)));
 for(const i of roots){const x=previewSelect(root,i);if(!x)continue;const before=nodes;
  // independent branch search to make budget symmetric
  const localMemo=new Map();let count=0;
  function branch(s,d){const k=key(s,d);if(localMemo.has(k)){hits++;return localMemo.get(k);}if(count>=budget||nodes>=maxNodes){cut=true;return value(s);}count++;nodes++;let best=value(s);
   if(d>0&&s.slots.length<s.limit)for(let j=0;j<s.stacks.length;j++){const y=previewSelect(s,j);if(y)best=Math.max(best,2*y.collected+4*y.finished+.9*branch(y,d-1));}
   localMemo.set(k,best);return best;}
  candidates.push({i,score:2*x.collected+4*x.finished+.9*branch(x,horizon),nodes:nodes-before});
 }
 candidates.sort((a,b)=>b.score-a.score||a.i-b.i);
 return {choice:candidates[0]?.i??null,candidates,nodes,hits,cut};
}
export const COGNITIVE=Object.freeze(['impulsive','conservative','economic','explorer','causal','h0','h1','h2','h3','h4','h5']);
export function cognitiveAgent(kind,{maxNodes=4096,onDecision=null}={}){
 if(!COGNITIVE.includes(kind))throw Error('Unknown cognitive agent');
 let remaining=-1,signature='',seen=new Map(),visited=new Set();
 const stats={decisions:0,nodes:0,cacheHits:0,cuts:0,rotations:0,planningCalls:0};
 const policy=o=>{
  if(o.status!=='playing')return null;
  const sig=JSON.stringify([o.slots,o.stacks]);
  if(remaining!==o.remaining){seen.clear();visited.clear();remaining=o.remaining;}
  if(sig!==signature){visited.clear();signature=sig;}
  for(const v of o.visible)seen.set(v.id,v);
  visited.add(o.camera);
  if(o.states.includes('collecting')){return {type:'tick'};}
  const scan=()=>{for(let d=1;d<o.cameraCount;d++){const i=(o.camera+d)%o.cameraCount;if(!visited.has(i)){stats.rotations++;return {type:'rotate',camera:i};}}return null;};
  const root=previewState(o,[...seen.values()]),choices=o.legalStacks.map(i=>{const q=o.stacks[i][0],x=previewSelect(root,i);return {i,q,x,available:root.supply.get(q.c)||0};}).filter(a=>a.x);
  if(!choices.length)return scan();
  const positive=choices.filter(a=>a.available>0);
  if(kind==='explorer'||!positive.length){const r=scan();if(r)return r;}
  let i;
  if(/^h[0-5]$/.test(kind)){
   const r=planPreview(o,{horizon:Number(kind[1]),seen:[...seen.values()],maxNodes});stats.planningCalls++;stats.nodes+=r.nodes;stats.cacheHits+=r.hits;stats.cuts+=Number(r.cut);i=r.choice;onDecision?.(structuredClone({observation:o,seen:[...seen.values()].flat(),plan:r}));
  }else{
   const next=a=>a.x.stacks[a.i][0],score=a=>{
    if(kind==='impulsive')return Number(a.available>0)*100-a.i;
    if(kind==='conservative')return 100*a.x.finished+Math.min(1,a.available/a.q.n)*10;
    if(kind==='economic')return 100*(root.slots.length-a.x.slots.length)+a.x.collected;
    if(kind==='causal'){
     // Observable proxy: successor demand and adjacent differently colored observed voxels.
     const own=[...seen.values()].filter(v=>v.c===a.q.c);let edges=0;
     for(const v of own){const p=v.id.split(',').map(Number);for(let j=0;j<3;j++)for(const d of [-1,1]){const b=p.slice();b[j]+=d;const n=seen.get(b.join(','));if(n&&n.c!==v.c)edges++;}}
     return 20*a.x.finished+2*a.x.collected+Math.min(10,edges)*.3+(next(a)?Math.min(1,(a.x.supply.get(next(a).c)||0)/next(a).n)*8:0);
    }
    return 20*a.x.finished+a.x.collected;
   };
   choices.sort((a,b)=>score(b)-score(a)||a.i-b.i);i=choices[0].i;
  }
  if(i===null||i===undefined)return scan();stats.decisions++;return {type:'select',stack:i};
 };
 policy.stats=()=>({...stats});return policy;
}
