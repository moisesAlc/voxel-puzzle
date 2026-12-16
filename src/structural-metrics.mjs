// GP-13.4: shape-independent structural metrics. No gameplay imports.
// Moved from strategic-metrics.mjs, which now holds the bounded state graph.
import {createVoxelGrid,cellKey} from './voxel-visibility.mjs';
const dirs=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
const ratio=(a,b)=>b?a/b:0;
export function structuralMetrics(model){
 const grid=createVoxelGrid(model.voxels),k=model.colors.length,N=grid.size;
 if(!N||!k)throw Error('Empty model');
 const counts=Array(k).fill(0),surface=Array(k).fill(0),depth=new Map(),queue=[],regions=Array(k).fill(0),seen=new Set();
 let edges=0,mixed=0;
 const adj=v=>dirs.map(([x,y,z])=>grid.get(cellKey(v.x+x,v.y+y,v.z+z)));
 const id=v=>cellKey(v.x,v.y,v.z);
 for(const v of grid.values()){
  if(v.c>=k)throw Error('Invalid color');
  counts[v.c]++;
  const ns=adj(v);if(ns.some(n=>!n)){surface[v.c]++;depth.set(id(v),0);queue.push(v);}
  for(const n of ns)if(n){edges++;if(n.c!==v.c)mixed++;}
  if(!seen.has(id(v))){
   regions[v.c]++;const component=[v];seen.add(id(v));
   for(let i=0;i<component.length;i++)for(const n of adj(component[i]))if(n?.c===v.c&&!seen.has(id(n))){seen.add(id(n));component.push(n);}
  }
 }
 const surfaceN=queue.length;
 for(let i=0;i<queue.length;i++)for(const n of adj(queue[i]))if(n&&!depth.has(id(n))){depth.set(id(n),depth.get(id(queue[i]))+1);queue.push(n);}
 const histogram=[],contacts=Array.from({length:k},()=>Array(k).fill(0));
 let inward=0,cross=0,depthSum=0;
 for(const v of grid.values()){
  const d=depth.get(id(v));histogram[d]=(histogram[d]||0)+1;depthSum+=d;
  for(const n of adj(v))if(n&&depth.get(id(n))<d){inward++;if(n.c!==v.c){cross++;contacts[n.c][v.c]++;}}
 }
 const cells=[...grid.values()],min=[0,1,2].map(i=>Math.min(...cells.map(v=>[v.x,v.y,v.z][i]))),max=[0,1,2].map(i=>Math.max(...cells.map(v=>[v.x,v.y,v.z][i])));
 const reflectionMismatch=[0,1,2].map(i=>ratio(cells.filter(v=>{const p=[v.x,v.y,v.z];p[i]=min[i]+max[i]-p[i];return grid.get(cellKey(...p))?.c!==v.c;}).length,N));
 const used=counts.filter(Boolean).length,entropy=-counts.filter(Boolean).reduce((s,n)=>s+n/N*Math.log2(n/N),0);
 const hiddenColors=counts.flatMap((n,i)=>n&&!surface[i]?[i]:[]);
 return {voxels:N,colors:used,counts,surface,surfaceVoxels:surfaceN,hiddenColors,entropyBits:entropy,normalizedEntropy:used>1?entropy/Math.log2(used):0,dominantShare:Math.max(...counts)/N,mixedAdjacency:ratio(mixed,edges),regions,regionCount:regions.reduce((a,b)=>a+b,0),fragmentation:ratio(regions.reduce((a,b)=>a+b,0)-used,N-used),reflectionMismatch,asymmetry:reflectionMismatch.reduce((a,b)=>a+b,0)/3,depthHistogram:histogram,meanDepth:depthSum/N,maxDepth:histogram.length-1,buriedShare:1-surfaceN/N,outwardContacts:contacts,crossDepthContacts:cross,crossDepthShare:ratio(cross,inward)};
}
// Structural proxy only: behavioral components of the proposed full SCI
// (slot pressure, rotation necessity and decision impact) remain unmeasured.
export function preliminarySCI(m){
 const components={colorPressure:Math.min(1,Math.max(0,(m.colors-5)/3)),dependencies:m.crossDepthShare,fragmentation:m.fragmentation,asymmetry:m.asymmetry,buriedShare:m.buriedShare,balance:m.normalizedEntropy};
 const weights={colorPressure:25,dependencies:20,fragmentation:15,asymmetry:15,buriedShare:20,balance:5};
 return {version:'structural-v1',score:Object.keys(weights).reduce((s,k)=>s+weights[k]*components[k],0),components,weights,behavioralValidated:false};
}
