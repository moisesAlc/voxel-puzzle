// GP-13.8.4.4.3: staged exposure geometry, browser-safe.
import {COLORS,NAMES} from './strategic-cube.mjs';
import {orbitCameras,findSpatialWitness,verifySpatialWitness,nextSpatialVoxel} from './spatial-solvability.mjs';
import {analyzeDependencies,traceExposure} from './strategic-dependencies.mjs';
import {createVoxelGrid,createView,cellKey} from './voxel-visibility.mjs';
const dirs=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
function rng(seed){if(!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff)throw Error('Invalid seed');let s=seed>>>0;return()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};}
export function generateDependencyCube(seed=1){
 const random=rng(seed),palette=[0,1,2,3,4,5,6,7];
 for(let i=7;i>0;i--){const j=Math.floor(random()*(i+1));[palette[i],palette[j]]=[palette[j],palette[i]];}
 const axis=Math.floor(random()*3),sign=random()<.5?-1:1,voxels=[];
 // Three nested shells, two contiguous regions each. Innermost 3^3
 // region has a two-color gate around the center; no scattered surface colors.
 for(let x=-3;x<=3;x++)for(let y=-3;y<=3;y++)for(let z=-3;z<=3;z++){
  const p=[x,y,z],depth=3-Math.max(...p.map(Math.abs)),side=p[axis]*sign;
  const u=p[(axis+1)%3],v=p[(axis+2)%3];
  // Interlocking stepped patches, never introduce interior colors on the surface.
  const offset=(((u+3)*3+(v+3)*5+depth)%5===0)?-2:(((u+3)+(v+3)*2)%4===0)?2:0;
  const band=depth===3?7:depth===2?(side===0?6:side<0?4:5):2*depth+Number(side+offset>=0);
  voxels.push([...p,palette[band]]);
 }
 return {id:'dependency-cube-v2',name:'Cubo — Dependências',capacity:20,colors:[...COLORS],names:[...NAMES],modelSeed:seed,voxels,palette,axis,sign};
}
export function exposureCounts(model,certificate){
 const grid=createVoxelGrid(model.voxels),samples=[],marks=[0,1/3,2/3,.8];let i=0;
 function capture(){const f=1-grid.size/model.voxels.length;while(i<marks.length&&f>=marks[i]-1e-10){const colors=new Set();for(const v of grid.values())if(dirs.some(([x,y,z])=>!grid.has(cellKey(v.x+x,v.y+y,v.z+z))))colors.add(v.c);samples.push({threshold:marks[i++],fraction:f,exposedColors:colors.size});}}
 capture();for(const a of certificate.actions)if(a.type==='collect'){grid.delete(a.voxel);capture();}return samples;
}
// Derive a chronological queue by actual spatial peeling. Alternate available
// colors and cap the batch size; asymmetric sizes create competing demands.
function mixedQueue(model,cameras,seed){
 const grid=createVoxelGrid(model.voxels),views=cameras.map(createView),random=rng(seed),queue=[];let camera=0,last=-1;
 function find(c){for(let j=0;j<views.length;j++){const i=(camera+j)%views.length,v=nextSpatialVoxel(grid,c,views[i],3);if(v)return {v,i};}return null;}
 while(grid.size){
  const exposed=new Set();for(const v of grid.values())if(dirs.some(([x,y,z])=>!grid.has(cellKey(v.x+x,v.y+y,v.z+z))))exposed.add(v.c);
  const order=[...exposed].map(c=>({c,priority:random()})).sort((a,b)=>Number(a.c===last)-Number(b.c===last)||a.priority-b.priority);
  let chosen=null;for(const {c} of order){const f=find(c);if(f){chosen={c,...f};break;}}
  if(!chosen)return null;
  const c=chosen.c,limit=[4,7,11,16][Math.floor(random()*4)];let n=0,f=chosen;
  while(f&&n<limit){grid.delete(cellKey(f.v.x,f.v.y,f.v.z));camera=f.i;n++;if(n<limit)f=find(c);}
  queue.push({c,n});last=c;
 }return queue;
}
export function pileMetrics(stacks){
 let longest=0,adjacent=0,transitions=0;const competitors=[];
 for(const s of stacks){let run=0,last=-1;for(const q of s){if(q.c===last){run++;adjacent++;}else{if(run)transitions++;run=1;}last=q.c;longest=Math.max(longest,run);}}
 for(let a=0;a<4;a++)for(let b=a+1;b<4;b++){const x=stacks[a][0],y=stacks[b][0];if(x&&y&&x.c===y.c&&x.n!==y.n&&stacks[a][1]&&stacks[b][1]&&stacks[a][1].c!==stacks[b][1].c)competitors.push({a,b,color:x.c,capacities:[x.n,y.n],next:[stacks[a][1].c,stacks[b][1].c]});}
 return {longest,adjacent,transitions,competitors};
}
// Assign in reference order with bounded monochrome run. Reserve two initial
// same-color collectors with unequal capacity, and force distinct next colors.
// A split of the first certified batch preserves collection order.
export function mixedPiles(queue,seed){
 const random=rng(seed),stacks=[[],[],[],[]],solution=[];
 const first=queue[0];if(!first||first.n<3)return null;
 const split=[{c:first.c,n:1},{c:first.c,n:first.n-1},...queue.slice(1)];
 function add(q,p){stacks[p].push({...q});solution.push(p);}
 add(split[0],0);add(split[1],1);
 for(const q of split.slice(2)){
  const candidates=stacks.map((s,p)=>{
   let run=0;for(let i=s.length-1;i>=0&&s[i].c===q.c;i--)run++;
   // Keep initial competitor previews different, favor mixed columns.
   const conflict=p===1&&s.length===1&&stacks[0][1]?.c===q.c||p===0&&s.length===1&&stacks[1][1]?.c===q.c;
   return {p,run,conflict,score:run*100+s.length*2+random()};
  }).filter(x=>x.run<2&&!x.conflict).sort((a,b)=>a.score-b.score);
  if(!candidates.length)return null;add(q,candidates[0].p);
 }
 return {stacks,solution,queue:split,metrics:pileMetrics(stacks)};
}
export function buildDependencyPuzzle({seed=1,aspect=.8,maxChecks=30000}={}){
 const model=generateDependencyCube(seed),cameras=orbitCameras(model,{aspect});
 const queue=mixedQueue(model,cameras,(seed^0x9e3779b9)>>>0);
 if(!queue)return {ok:false,reason:'No spatial queue',model};
 // A final run of one color can exceed available heterogeneous positions:
 // merge consecutive same-color batches up to capacity 20 before assignment.
 const compact=[];for(const q of queue){const last=compact.at(-1);if(last?.c===q.c&&last.n+q.n<=20)last.n+=q.n;else compact.push({...q});}
 for(let attempt=0;attempt<32;attempt++){
  const d=mixedPiles(compact,(seed+attempt)>>>0);if(!d||!d.metrics.competitors.length)continue;
  const proof=findSpatialWitness(model,d.stacks,d.solution,{cameras,maxChecks});
  if(!proof.ok||!verifySpatialWitness(model,d.stacks,proof.certificate).ok)continue;
  return {ok:true,model,...d,certificate:proof.certificate,dependencies:analyzeDependencies(model),exposureEvents:traceExposure(model,proof.certificate),exposure:exposureCounts(model,proof.certificate)};
 }
 return {ok:false,reason:'No certified heterogeneous distribution',model};
}
