// GP-12.6: conservative progress assessment and on-demand rotation hints.
import {createVisibilityCache} from './visibility-cache.mjs';
import {collectorStates,COLLECTOR_STATES as S} from './spatial-collection.mjs';
import {createView,cellKey} from './voxel-visibility.mjs';
import {nextSpatialVoxel} from './spatial-solvability.mjs';
export const PROGRESS=Object.freeze({WON:'won',COLLECTING:'collecting',IN_FLIGHT:'in-flight',SELECT:'select',ROTATE:'rotate',UNPROVEN:'unproven',BLOCKED:'blocked',INVALID:'invalid'});
const P=PROGRESS;
const directions=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
// No exposed active-color voxel => no possible first removal from any
// perspective. A finite camera search is NOT a proof of impossibility.
export function assessProgress(grid,slots,stacks,view,{minSamples=3,cache=createVisibilityCache(),revision=0}={}){
  const states=collectorStates(grid,slots,view,{minSamples,cache,revision});
  if(!Array.isArray(stacks)||stacks.length!==4||!stacks.every(s=>Array.isArray(s)&&s.every(q=>q&&Number.isSafeInteger(q.c)&&q.c>=0&&Number.isInteger(q.n)&&q.n>=1&&q.n<=20)))throw Error('Invalid stacks');
  const counts=new Map(),assigned=new Map();
  const add=(m,c,n)=>m.set(c,(m.get(c)||0)+n);
  for(const v of grid.values())add(counts,v.c,1);
  for(const s of slots)if(s&&s.n)add(assigned,s.c,s.n);
  for(const col of stacks)for(const q of col)add(assigned,q.c,q.n);
  const result=(status,reason)=>({status,reason,states,defeat:status===P.BLOCKED});
  if([...new Set([...counts.keys(),...assigned.keys()])].some(c=>(counts.get(c)||0)!==(assigned.get(c)||0)))return result(P.INVALID,'Capacity mismatch');
  if(slots.some(s=>s?.pending>0))return result(P.IN_FLIGHT,'Wait for arrivals');
  if(!grid.size)return result(P.WON,'All voxels collected');
  if(states.includes(S.COLLECTING))return result(P.COLLECTING,'Visible matching voxel');
  if(states.includes(S.EMPTY)&&stacks.some(s=>s.length))return result(P.SELECT,'Free slot and selectable collector');
  const colors=new Set(slots.filter(s=>s?.n>0).map(s=>s.c));
  const exposed=[...grid.values()].some(v=>colors.has(v.c)&&directions.some(([x,y,z])=>!grid.has(cellKey(v.x+x,v.y+y,v.z+z))));
  if(exposed)return result(P.ROTATE,'Matching exposed voxel may become visible');
  // Require all five spaces occupied by unfinished collectors for defeat.
  if(slots.every(s=>s?.n>0))return result(P.BLOCKED,'All slots occupied; no active color has any exposed voxel');
  return result(P.UNPROVEN,'No proven next action; do not declare defeat');
}
const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
const clamp=x=>Math.max(-1,Math.min(1,x));
// Directional hint is a verified sampled destination, not an instruction
// to rotate automatically. Angular distance is between camera look vectors;
// orbit cameras must share a target with current view for this interpretation.
export function rotationHint(grid,slots,stacks,view,cameras,{minSamples=3,maxViews=60,cache=createVisibilityCache(),revision=0}={}){
  if(!Array.isArray(cameras)||!Number.isInteger(maxViews)||maxViews<0)throw Error('Invalid hint budget');
  const progress=assessProgress(grid,slots,stacks,view,{minSamples,cache,revision});
  const active=[...new Set(slots.filter(s=>s?.n>0).map(s=>s.c))];
  if(![P.ROTATE,P.SELECT,P.UNPROVEN].includes(progress.status))return {kind:progress.status,checked:0};
  // Prefer ongoing collectors; offer a top-of-stack hint only if none
  // of the active colors is found in the current or sampled views.
  const tops=progress.states.includes(S.EMPTY)?stacks.flatMap((s,i)=>s.length?[{stack:i,color:s[0].c}]:[]):[];
  const candidates=[{index:-1,view,angle:0},...cameras.slice(0,maxViews).map((spec,index)=>{
    const v=createView(spec);
    return {index,view:v,angle:Math.acos(clamp(dot(view.forward,v.forward)))*180/Math.PI};
  })].sort((a,b)=>a.angle-b.angle||a.index-b.index);
  let checked=0,bestTop=null;
  for(const candidate of candidates){
    if(candidate.index>=0)checked++;
    for(const color of active){
      const v=(cache?cache.next(grid,color,candidate.view,minSamples,revision):nextSpatialVoxel(grid,color,candidate.view,minSamples));
      if(v)return {kind:candidate.index<0?'collect':'rotate',color,cameraIndex:candidate.index,angleDegrees:candidate.angle,voxel:cellKey(v.x,v.y,v.z),checked};
    }
    if(!bestTop)for(const {stack,color} of tops){
      const v=(cache?cache.next(grid,color,candidate.view,minSamples,revision):nextSpatialVoxel(grid,color,candidate.view,minSamples));
      if(v){bestTop={kind:candidate.index<0?'select':'select-and-rotate',stack,color,cameraIndex:candidate.index,angleDegrees:candidate.angle,voxel:cellKey(v.x,v.y,v.z)};break;}
    }
  }
  if(bestTop)return {...bestTop,checked};
  return {kind:'unproven',checked,reason:'No matching voxel found in sampled views'};
}
