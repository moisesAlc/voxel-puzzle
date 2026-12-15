// GP-12.1–2: geometry-only visibility, independent of rendering and gameplay.
// Voxel centers are integer grid coordinates, cubes extend +/- 0.5.
const EPS=1e-9;
const add=(a,b)=>a.map((v,i)=>v+b[i]);
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const mul=(a,k)=>a.map(v=>v*k);
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>Math.hypot(...a);
const unit=a=>{const n=norm(a);if(n<EPS)throw Error('Degenerate direction');return mul(a,1/n);};
const vector=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);
export const cellKey=(x,y,z)=>x+','+y+','+z;
const key=p=>cellKey(...p);
const faces=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
const cell=p=>p.map(v=>Math.floor(v+.5));
export function createVoxelGrid(voxels){
  if(!Array.isArray(voxels))throw Error('Invalid voxels');
  const grid=new Map();
  for(const v of voxels){
    if(!Array.isArray(v)||v.length!==4||!v.every(Number.isSafeInteger)||v[3]<0)throw Error('Invalid voxel');
    const [x,y,z,c]=v,k=cellKey(x,y,z);
    if(grid.has(k))throw Error('Duplicate voxel');
    grid.set(k,{x,y,z,c});
  }
  return grid;
}
// Segment DDA: first occupied cell whose interior the segment traverses.
// Exact edge/corner ties advance all tied axes (zero-width touches do not occlude).
// Endpoints are inclusive, but face samples are moved slightly inside the target.
export function firstVoxelOnRay(grid,origin,end){
  if(!vector(origin)||!vector(end))throw Error('Invalid ray');
  const delta=sub(end,origin),distance=norm(delta);
  if(distance<EPS)return grid.get(key(cell(origin)))||null;
  const dir=mul(delta,1/distance);
  // Start infinitesimally along the ray to resolve boundary starts.
  const start=add(origin,mul(dir,Math.min(1e-8,distance/2)));
  const travel=norm(sub(end,start)),p=cell(start);
  const step=dir.map(v=>Math.sign(v));
  const stride=dir.map(v=>v===0?Infinity:Math.abs(1/v));
  const next=dir.map((v,i)=>v===0?Infinity:Math.max(0,(p[i]+step[i]*.5-start[i])/v));
  // Bound number of traversed cells by the Manhattan distance, plus tolerance.
  const limit=cell(end).reduce((s,v,i)=>s+Math.abs(v-p[i]),0)+4;
  for(let count=0;count<limit;count++){
    const hit=grid.get(key(p));if(hit)return hit;
    const t=Math.min(...next);
    if(t>=travel-EPS)return null;
    for(let i=0;i<3;i++)if(Math.abs(next[i]-t)<=EPS){p[i]+=step[i];next[i]+=stride[i];}
  }
  return null;
}
// Camera coordinates must use the same grid-space origin as the voxel Map.
// fovY in degrees; near/far in grid units. Perspective projection matches Three.js.
export function createView({position,target,up=[0,1,0],fovY=38,aspect=1,near=.1,far=100}){
  if(!vector(position)||!vector(target)||!vector(up)||!Number.isFinite(fovY)||fovY<=0||fovY>=180||!Number.isFinite(aspect)||aspect<=0||!Number.isFinite(near)||!Number.isFinite(far)||near<=0||far<=near)throw Error('Invalid camera');
  const forward=unit(sub(target,position)),right=unit(cross(forward,up)),vertical=cross(right,forward);
  const tanY=Math.tan(fovY*Math.PI/360);
  return {position:[...position],forward,right,vertical,tanY,tanX:tanY*aspect,near,far};
}
export function projectPoint(view,p){
  const d=sub(p,view.position),depth=dot(d,view.forward);
  if(depth<view.near||depth>view.far)return null;
  const x=dot(d,view.right)/(depth*view.tanX),y=dot(d,view.vertical)/(depth*view.tanY);
  return {x,y,depth,inFrame:Math.abs(x)<=1&&Math.abs(y)<=1};
}
const offsets=[-.3,0,.3];
// 3 of 9 samples on any one face by default. This is sampled visibility,
// not an exact measure of projected area. Early exit is optional for boolean queries.
export function voxelVisibility(grid,voxel,view,{minSamples=3,earlyExit=false,onRay=null}={}){
  if(!Number.isInteger(minSamples)||minSamples<1||minSamples>9)throw Error('Invalid sample threshold');
  const p=[voxel.x,voxel.y,voxel.z],id=key(p);
  if(!grid.has(id))return {visible:false,maxSamples:0,faces:[]};
  let maxSamples=0;const results=[];
  for(const normal of faces){
    if(grid.has(key(add(p,normal))))continue;
    const center=add(p,mul(normal,.5));
    if(dot(normal,sub(view.position,center))<=EPS)continue;
    const axes=[0,1,2].filter(i=>normal[i]===0);
    let visible=0,tested=0;
    for(const a of offsets){
      for(const b of offsets){
        const point=center.slice();point[axes[0]]+=a;point[axes[1]]+=b;
        tested++;
        const projection=projectPoint(view,point);
        if(!projection?.inFrame)continue;
        onRay?.();
        const hit=firstVoxelOnRay(grid,view.position,sub(point,mul(normal,1e-6)));
        if(hit&&cellKey(hit.x,hit.y,hit.z)===id)visible++;
        if(earlyExit&&visible>=minSamples)return {visible:true,maxSamples:Math.max(maxSamples,visible),faces:[...results,{normal:[...normal],visible,tested}],partial:true};
      }
    }
    maxSamples=Math.max(maxSamples,visible);
    results.push({normal:[...normal],visible,tested});
  }
  return {visible:maxSamples>=minSamples,maxSamples,faces:results};
}
export function visibleVoxels(grid,view,{colors=null,minSamples=3}={}){
  const filter=colors===null?null:new Set(colors),result=[];
  for(const voxel of grid.values()){
    if(filter&&!filter.has(voxel.c))continue;
    const visibility=voxelVisibility(grid,voxel,view,{minSamples});
    if(visibility.visible)result.push({voxel,visibility});
  }
  return result;
}
