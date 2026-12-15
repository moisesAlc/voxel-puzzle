// GP-13.1–3: deterministic 7^3 normal-profile geometry, independent of game.
import {layerOf,analyzeDependencies,traceExposure} from './strategic-dependencies.mjs';
import {validateSpatialLevel,verifySpatialWitness} from './spatial-solvability.mjs';
import {distributeQueue} from './four-stacks.mjs';
import {createVoxelGrid,createView,cellKey} from './voxel-visibility.mjs';
import {orbitCameras,nextSpatialVoxel} from './spatial-solvability.mjs';
export const COLORS=Object.freeze(['#dc4058','#498ce0','#38b484','#edc34b','#a78bfa','#ff9257','#eeeeee','#526579']);
export const NAMES=Object.freeze(['Vermelho','Azul','Verde','Amarelo','Roxo','Laranja','Branco','Grafite']);
export const QUOTAS=Object.freeze([[50,15,0,0],[40,20,0,0],[40,15,0,0],[35,10,0,0],[28,12,0,0],[25,10,0,0],[0,14,11,0],[0,2,15,1]].map(Object.freeze));
function rng(seed){
 if(!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff)throw Error('Invalid seed');
 let s=seed>>>0;return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};
}
export function generateStrategicCube(modelSeed=1){
 const random=rng(modelSeed),voxels=[];
 // Seeded asymmetric anchors per color; nearest-anchor allocation within
 // each shell with exact quotas. Noise fragments patches without pure shuffle.
 const anchors=COLORS.map(()=>Array.from({length:3},()=>Array.from({length:3},()=>random()*6-3)));
 for(let layer=0;layer<4;layer++){
   const cells=[];
   for(let x=-3;x<=3;x++)for(let y=-3;y<=3;y++)for(let z=-3;z<=3;z++)if(layerOf(x,y,z)===layer)cells.push([x,y,z]);
   const candidates=[];
   for(let i=0;i<cells.length;i++)for(let c=0;c<8;c++)if(QUOTAS[c][layer]){
     const p=cells[i],distance=Math.min(...anchors[c].map(a=>a.reduce((s,v,j)=>s+(v-p[j])**2,0)));
     candidates.push({i,c,score:distance+random()*5});
   }
   candidates.sort((a,b)=>a.score-b.score||a.i-b.i||a.c-b.c);
   const left=QUOTAS.map(q=>q[layer]),assigned=new Map();
   for(const {i,c} of candidates)if(!assigned.has(i)&&left[c]){assigned.set(i,c);left[c]--;}
   if(assigned.size!==cells.length||left.some(Boolean))throw Error('Quota allocation failed');
   cells.forEach((p,i)=>voxels.push([...p,assigned.get(i)]));
 }
 return {id:'strategic-cube',name:'Cubo Estratégico',capacity:20,colors:[...COLORS],names:[...NAMES],modelSeed,voxels};
}
// Construct a spatially legal queue directly if the geometric queue cannot
// be replayed. Each batch follows the exact DDA first-eligible policy.
// Profile changes collector capacities only in this version.
function spatialQueue(model,seed,profile,cameras,minSamples){
 const weights={easy:[65,30],normal:[30,55],hard:[20,40],expert:[15,25]}[profile];
 if(!weights)throw Error('Unknown profile');
 const random=rng(seed),grid=createVoxelGrid(model.voxels),views=cameras.map(createView),queue=[];
 let last=0;
 function find(c){
   for(let i=0;i<views.length;i++){
     const index=(last+i)%views.length,v=nextSpatialVoxel(grid,c,views[index],minSamples);
     if(v){last=index;return v;}
   }
   return null;
 }
 while(grid.size){
   const counts=Array(8).fill(0);
   for(const v of grid.values())counts[v.c]++;
   const order=counts.map((n,c)=>({n,c})).filter(q=>q.n).sort((a,b)=>b.n-a.n||a.c-b.c);
   let chosen=null;
   for(const {c} of order){const v=find(c);if(v){chosen={c,v};break;}}
   if(!chosen)return null;
   const r=random()*100,limit=r<weights[0]?5:r<weights[0]+weights[1]?10:20;
   let n=0,v=chosen.v;
   while(v&&n<limit){grid.delete(cellKey(v.x,v.y,v.z));n++;if(n<limit)v=find(chosen.c);}
   queue.push({c:chosen.c,n});
 }
 return queue;
}
export function generateStrategicPuzzle({modelSeed=1,collectorSeed=1,profile='normal',aspect=.8,minSamples=3,maxChecks=20000}={}){
 const model=generateStrategicCube(modelSeed),dependencies=analyzeDependencies(model);
 const cameras=orbitCameras(model,{aspect});
 let proof=validateSpatialLevel(model,{profile,seed:collectorSeed,cameras,minSamples,maxChecks});
 let method='geometric-queue';
 if(!proof.ok){
   const queue=spatialQueue(model,collectorSeed,profile,cameras,minSamples);
   if(!queue)return {ok:false,status:'unproven',reason:'No spatial queue found',model,dependencies};
   const {stacks,solution}=distributeQueue(queue,collectorSeed);
   // Replay must use the actual same selection policy. No silent acceptance.
   proof={...findWitness(model,stacks,solution,{cameras,minSamples,maxChecks}),stacks,solution};
   method='spatial-queue';
 }
 if(!proof.ok)return {ok:false,status:'unproven',reason:proof.reason,model,dependencies};
 const replay=verifySpatialWitness(model,proof.stacks,proof.certificate);
 if(!replay.ok)return {ok:false,status:'unproven',reason:'Replay failed',model,dependencies};
 return {ok:true,status:'proven',model,dependencies,method,collectorSeed,profile,stacks:proof.stacks,solution:proof.solution,certificate:proof.certificate,exposureEvents:traceExposure(model,proof.certificate),checks:proof.checks};
}
import {findSpatialWitness as findWitness} from './spatial-solvability.mjs';
