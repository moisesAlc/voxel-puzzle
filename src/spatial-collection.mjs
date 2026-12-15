// GP-12.5: standalone collection step; no renderer, audio or persistence.
import {nextSpatialVoxel} from './spatial-solvability.mjs';
import {createVisibilityCache} from './visibility-cache.mjs';
import {cellKey} from './voxel-visibility.mjs';
import {validSlotCount} from './four-stacks.mjs';
export const COLLECTOR_STATES=Object.freeze({
  EMPTY:'empty',COLLECTING:'collecting',WAITING_ROTATION:'waiting-rotation',
  WAITING_EXPOSURE:'waiting-exposure',FINISHING:'finishing'
});
const S=COLLECTOR_STATES;
const dirs=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
function exposed(grid,v){return dirs.some(([x,y,z])=>!grid.has(cellKey(v.x+x,v.y+y,v.z+z)));}
function validate(grid,slots,minSamples){
  if(!(grid instanceof Map)||!Array.isArray(slots)||!validSlotCount(slots.length)||
    !slots.every(s=>s===null||(s&&Number.isSafeInteger(s.c)&&s.c>=0&&Number.isInteger(s.n)&&s.n>=0&&s.n<=20&&Number.isInteger(s.pending??0)&&(s.pending??0)>=0&&s.n+(s.pending??0)<=20))||
    !Number.isInteger(minSamples)||minSamples<1||minSamples>9)throw Error('Invalid collection state');
}
function classify(grid,s,view,minSamples,lookup){
  if(!s)return S.EMPTY;
  if(!s.n)return s.pending?S.FINISHING:S.EMPTY;
  if(lookup(grid,s.c,view,minSamples))return S.COLLECTING;
  for(const v of grid.values())if(v.c===s.c&&exposed(grid,v))return S.WAITING_ROTATION;
  return S.WAITING_EXPOSURE;
}
// States describe current eligibility, not a guarantee of eventual reachability.
// An exposed voxel inside a sealed cavity may still be waiting-rotation.
export function collectorStates(grid,slots,view,{minSamples=3,cache=null,revision=0}={}){
  validate(grid,slots,minSamples);
  const lookup=cache?(g,c,v,m)=>cache.next(g,c,v,m,revision):nextSpatialVoxel;
  return slots.map(s=>classify(grid,s,view,minSamples,lookup));
}
// Pure step: shallow copy the voxel Map and copy slot records. Recheck visibility
// after every removal; match the GP-12.4 first-eligible policy. Default one
// removal per slot per step; callers may explicitly choose up to three.
// pending counts launches not yet acknowledged by the renderer.
export function spatialCollectionStep(grid,slots,view,{minSamples=3,perSlot=1,cache=createVisibilityCache()}={}){
  validate(grid,slots,minSamples);
  if(!Number.isInteger(perSlot)||perSlot<1||perSlot>3)throw Error('Invalid collection rate');
  const remaining=new Map(grid),next=slots.map(s=>s&&({...s,pending:s.pending??0})),launches=[];
  let revision=0;
  const lookup=(g,c,v,m)=>cache?cache.next(g,c,v,m,revision):nextSpatialVoxel(g,c,v,m);
  for(let i=0;i<next.length;i++){
    const s=next[i];if(!s)continue;
    if(!s.n&&!s.pending){next[i]=null;continue;}
    for(let j=0;j<perSlot&&s.n>0;j++){
      const v=lookup(remaining,s.c,view,minSamples);
      if(!v)break;
      const id=cellKey(v.x,v.y,v.z);
      remaining.delete(id);revision++;s.n--;s.pending++;
      launches.push({slot:i,voxel:id,c:v.c});
    }
  }
  return {grid:remaining,slots:next,launches,states:collectorStates(remaining,next,view,{minSamples,cache,revision})};
}
// Acknowledge actual arrival; do not release a full collector before its
// final flying voxel arrives. The caller must acknowledge each launch once.
export function acknowledgeArrival(slots,index){
  if(!Array.isArray(slots)||!validSlotCount(slots.length)||!Number.isInteger(index)||index<0||index>=slots.length||!slots[index]||!Number.isInteger(slots[index].pending)||slots[index].pending<1)throw Error('Invalid arrival');
  const next=slots.map(s=>s&&({...s})),s=next[index];
  s.pending--;
  if(!s.n&&!s.pending)next[index]=null;
  return next;
}
