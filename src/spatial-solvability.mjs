// GP-12.4: bounded spatial witness search and replay; no runtime integration.
import {generateStacks,selectTop,STACK_COUNT,SLOT_COUNT} from './four-stacks.mjs';
import {createVoxelGrid,createView,voxelVisibility,cellKey} from './voxel-visibility.mjs';
const fail=(reason,extra={})=>({ok:false,status:'unproven',reason,...extra});
const clone=s=>s.map(col=>col.map(q=>({...q})));
// Match the game's centered orbit, FOV and clipping planes. Camera positions
// remain in grid coordinates. Avoid exact poles (parallel up vector).
export function orbitCameras(model,{aspect=1,fovY=38,near=.1,far=100,azimuthSteps=12,elevations=[0,35,-35,75,-75]}={}){
  const grid=createVoxelGrid(model.voxels);
  if(!grid.size||!Number.isInteger(azimuthSteps)||azimuthSteps<1||!Array.isArray(elevations)||!elevations.length||elevations.some(e=>!Number.isFinite(e)||Math.abs(e)>=90)||!Number.isFinite(aspect)||aspect<=0)throw Error('Invalid orbit');
  const coords=[...grid.values()].map(v=>[v.x,v.y,v.z]);
  const min=[0,1,2].map(i=>Math.min(...coords.map(p=>p[i]))),max=[0,1,2].map(i=>Math.max(...coords.map(p=>p[i])));
  const target=min.map((v,i)=>(v+max[i])/2);
  const radius=Math.hypot(...max.map((v,i)=>(v-min[i]+1)/2));
  const vertical=fovY*Math.PI/360,horizontal=Math.atan(Math.tan(vertical)*aspect);
  const distance=radius/Math.sin(Math.min(vertical,horizontal))*1.1;
  const cameras=[];
  for(const e of elevations)for(let i=0;i<azimuthSteps;i++){
    const a=i*2*Math.PI/azimuthSteps,b=e*Math.PI/180;
    const position=[target[0]+distance*Math.cos(b)*Math.sin(a),target[1]+distance*Math.sin(b),target[2]+distance*Math.cos(b)*Math.cos(a)];
    const spec={position,target:[...target],fovY,aspect,near,far};
    createView(spec);cameras.push(spec);
  }
  return cameras;
}
function setup(model,stacks,cameras,minSamples){
  if(!Array.isArray(model.colors)||!model.colors.length)throw Error('Invalid colors');
  const grid=createVoxelGrid(model.voxels);
  if(!grid.size||!Array.isArray(stacks)||stacks.length!==STACK_COUNT||!stacks.every(Array.isArray))throw Error('Invalid state');
  if(!Array.isArray(cameras)||!cameras.length||!Number.isInteger(minSamples)||minSamples<1||minSamples>9)throw Error('Invalid visibility settings');
  const counts=model.colors.map(()=>0),assigned=model.colors.map(()=>0);
  for(const v of grid.values()){if(v.c>=counts.length)throw Error('Invalid voxel color');counts[v.c]++;}
  for(const col of stacks)for(const q of col){
    if(!q||!Number.isInteger(q.c)||q.c<0||q.c>=counts.length||!Number.isInteger(q.n)||q.n<1||q.n>20)throw Error('Invalid collector');
    assigned[q.c]+=q.n;
  }
  return {grid,columns:clone(stacks),views:cameras.map(createView),balanced:counts.every((n,i)=>n===assigned[i])};
}
// Exact future-runtime policy proposed here: first eligible matching voxel
// in Map insertion order, one removal at a time. A future runtime with a
// different removal policy or camera constraints must revalidate its witness.
export function nextSpatialVoxel(grid,color,view,minSamples=3){
  for(const v of grid.values())if(v.c===color&&voxelVisibility(grid,v,view,{minSamples,earlyExit:true}).visible)return v;
  return null;
}
export function findSpatialWitness(model,stacks,solution,{cameras=orbitCameras(model),minSamples=3,maxChecks=200000}={}){
  if(!Number.isSafeInteger(maxChecks)||maxChecks<1)throw Error('Invalid search budget');
  const state=setup(model,stacks,cameras,minSamples);
  let {grid,columns,views}=state,slots=Array(SLOT_COUNT).fill(null),checks=0,lastCamera=0;
  const actions=[];
  if(!state.balanced)return fail('Color capacity mismatch');
  if(!Array.isArray(solution)||solution.length!==columns.reduce((n,s)=>n+s.length,0))return fail('Invalid reference sequence');
  for(const index of solution){
    const selected=selectTop(columns,slots,index);
    if(!selected.ok)return fail(selected.reason,{checks,collected:model.voxels.length-grid.size});
    columns=selected.stacks;slots=selected.slots;
    actions.push({type:'select',stack:index});
    const slot=selected.slot;
    while(slots[slot]){
      let found=null;
      for(let offset=0;offset<views.length;offset++){
        const camera=(lastCamera+offset)%views.length;
        if(++checks>maxChecks)return fail('Search budget exhausted',{checks:checks-1,collected:model.voxels.length-grid.size});
        const v=nextSpatialVoxel(grid,slots[slot].c,views[camera],minSamples);
        if(v){found={camera,v};break;}
      }
      if(!found)return fail('No visible matching voxel in sampled cameras',{checks,collected:model.voxels.length-grid.size});
      const {camera,v}=found,id=cellKey(v.x,v.y,v.z);
      actions.push({type:'collect',camera,voxel:id,slot});
      grid.delete(id);lastCamera=camera;
      if(--slots[slot].n===0)slots[slot]=null;
    }
  }
  if(grid.size||columns.some(s=>s.length)||slots.some(Boolean))return fail('Incomplete resolution',{checks});
  return {ok:true,status:'proven',checks,collected:model.voxels.length,certificate:{version:1,minSamples,cameras:JSON.parse(JSON.stringify(cameras)),actions}};
}
// Replay independently from pristine state, reject tampering, enforce actual
// selection, colour, capacity, current visibility and exact removal policy.
export function verifySpatialWitness(model,stacks,certificate){
  if(certificate?.version!==1||!Array.isArray(certificate.actions))return fail('Invalid certificate');
  let state;
  try{state=setup(model,stacks,certificate.cameras,certificate.minSamples);}catch(e){return fail(e.message);}
  let {grid,columns,views}=state,slots=Array(SLOT_COUNT).fill(null);
  if(!state.balanced)return fail('Color capacity mismatch');
  for(let i=0;i<certificate.actions.length;i++){
    const a=certificate.actions[i];
    if(a?.type==='select'){
      // Search certificates use one active collector at a time.
      if(slots.some(Boolean))return fail('Collector still active',{step:i});
      const r=selectTop(columns,slots,a.stack);
      if(!r.ok)return fail(r.reason,{step:i});
      columns=r.stacks;slots=r.slots;
    }else if(a?.type==='collect'){
      if(!Number.isInteger(a.slot)||!slots[a.slot]||!Number.isInteger(a.camera)||!views[a.camera])return fail('Invalid collection action',{step:i});
      const s=slots[a.slot],v=nextSpatialVoxel(grid,s.c,views[a.camera],certificate.minSamples);
      if(!v||cellKey(v.x,v.y,v.z)!==a.voxel)return fail('Voxel not eligible or wrong order',{step:i});
      grid.delete(a.voxel);if(--s.n===0)slots[a.slot]=null;
    }else return fail('Unknown action',{step:i});
  }
  if(grid.size||columns.some(s=>s.length)||slots.some(Boolean))return fail('Incomplete certificate');
  return {ok:true,status:'proven',collected:model.voxels.length};
}
export function validateSpatialLevel(model,{profile='normal',seed=1,...options}={}){
  const {stacks,solution}=generateStacks(model,{profile,seed});
  const result=findSpatialWitness(model,stacks,solution,options);
  if(!result.ok)return {...result,stacks,solution};
  const replay=verifySpatialWitness(model,stacks,result.certificate);
  return replay.ok?{...result,stacks,solution}:fail('Witness replay failed',{replay,stacks,solution});
}
