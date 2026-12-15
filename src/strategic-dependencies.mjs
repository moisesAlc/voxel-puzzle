// GP-13.3: local geometric dependencies, not mandatory global color order.
import {createVoxelGrid,cellKey} from './voxel-visibility.mjs';
const dirs=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
export const layerOf=(x,y,z)=>3-Math.max(Math.abs(x),Math.abs(y),Math.abs(z));
export function analyzeDependencies(model){
 const grid=createVoxelGrid(model.voxels),k=model.colors.length;
 const exposed=Array(k).fill(0),neighbors=Array.from({length:k},()=>Array(k).fill(0)),regions=[];
 const visited=new Set();
 for(const [id,v] of grid){
   const adj=dirs.map(([x,y,z])=>grid.get(cellKey(v.x+x,v.y+y,v.z+z)));
   if(adj.some(n=>!n))exposed[v.c]++;
   // For each inward voxel, record outward neighbors of different colors.
   // Each is a potential local exposure route, not an AND prerequisite.
   for(const n of adj)if(n&&n.c!==v.c&&layerOf(n.x,n.y,n.z)<layerOf(v.x,v.y,v.z))neighbors[n.c][v.c]++;
   if(visited.has(id))continue;
   const queue=[v];visited.add(id);
   for(let i=0;i<queue.length;i++){
     const a=queue[i];
     for(const [x,y,z] of dirs){
       const key=cellKey(a.x+x,a.y+y,a.z+z),b=grid.get(key);
       if(b?.c===v.c&&!visited.has(key)){visited.add(key);queue.push(b);}
     }
   }
   regions.push({color:v.c,size:queue.length});
 }
 return {exposed,hiddenColors:exposed.flatMap((n,i)=>n?[]:[i]),outwardContacts:neighbors,regions};
}
// Exact witness-dependent exposure events: initially buried voxels whose first
// free face appears because a particular adjacent voxel was removed.
export function traceExposure(model,certificate){
 const grid=createVoxelGrid(model.voxels),events=[];
 for(const action of certificate.actions){
   if(action.type!=='collect')continue;
   const v=grid.get(action.voxel);if(!v)throw Error('Unknown removal');
   for(const [x,y,z] of dirs){
     const id=cellKey(v.x+x,v.y+y,v.z+z),n=grid.get(id);
     if(n&&dirs.every(([a,b,c])=>grid.has(cellKey(n.x+a,n.y+b,n.z+c))))events.push({removed:action.voxel,revealed:id,from:v.c,to:n.c});
   }
   grid.delete(action.voxel);
 }
 if(grid.size)throw Error('Incomplete exposure trace');
 return events;
}
