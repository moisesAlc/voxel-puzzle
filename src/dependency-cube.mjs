// GP-13.8.4.4.3: staged exposure geometry, browser-safe.
import {COLORS,NAMES} from './strategic-cube.mjs';
import {orbitCameras,findSpatialWitness,verifySpatialWitness} from './spatial-solvability.mjs';
import {analyzeDependencies,traceExposure} from './strategic-dependencies.mjs';
import {createVoxelGrid,cellKey} from './voxel-visibility.mjs';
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
  const band=depth===3?7:depth===2?(side<0?5:6):2*depth+Number(side>=0);
  voxels.push([...p,palette[band]]);
 }
 return {id:'dependency-cube-v1',name:'Cubo — Dependências',capacity:20,colors:[...COLORS],names:[...NAMES],modelSeed:seed,voxels,palette,axis,sign};
}
export function exposureCounts(model,certificate){
 const grid=createVoxelGrid(model.voxels),samples=[],marks=[0,1/3,2/3,.8];let i=0;
 function capture(){const f=1-grid.size/model.voxels.length;while(i<marks.length&&f>=marks[i]-1e-10){const colors=new Set();for(const v of grid.values())if(dirs.some(([x,y,z])=>!grid.has(cellKey(v.x+x,v.y+y,v.z+z))))colors.add(v.c);samples.push({threshold:marks[i++],fraction:f,exposedColors:colors.size});}}
 capture();for(const a of certificate.actions)if(a.type==='collect'){grid.delete(a.voxel);capture();}return samples;
}
function batch(n,random){const q=[];while(n){const k=Math.min(n,[8,12,16,20][Math.floor(random()*4)]);q.push(k);n-=k;}return q;}
// Ordered region queue: reserve one pile for the currently enabling region,
// and put future-region demands into the other piles. The next stage moves
// the enabling pile, so blindly draining a single pile is not a solution.
export function buildDependencyPuzzle({seed=1,aspect=.8,maxChecks=30000}={}){
 const model=generateDependencyCube(seed),random=rng((seed^0x9e3779b9)>>>0),queue=[],stacks=[[],[],[],[]],solution=[];
 const counts=Array(8).fill(0);for(const v of model.voxels)counts[v[3]]++;
 const order=model.palette;
 for(let stage=0;stage<order.length;stage++){
  const c=order[stage],n=counts[c],pile=(stage+seed%4)%4;
  // Split each inner region into several batches to create persistent slot
  // pressure when selected too early. Keep outer batches substantial.
  const sizes=stage>=2?Array.from({length:Math.ceil(n/5)},(_,i)=>Math.min(5,n-i*5)):batch(n,random);
  for(const size of sizes){const q={c,n:size};queue.push(q);stacks[pile].push(q);solution.push(pile);}
 }
 const cameras=orbitCameras(model,{aspect}),proof=findSpatialWitness(model,stacks,solution,{cameras,maxChecks});
 if(!proof.ok||!verifySpatialWitness(model,stacks,proof.certificate).ok)return {ok:false,reason:proof.reason??'Replay failed',model};
 return {ok:true,model,stacks,solution,certificate:proof.certificate,queue,dependencies:analyzeDependencies(model),exposureEvents:traceExposure(model,proof.certificate),exposure:exposureCounts(model,proof.certificate)};
}
