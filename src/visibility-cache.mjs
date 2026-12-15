// GP-12.7: exact camera/occupancy scoped cache, opt-in and renderer independent.
import {voxelVisibility} from './voxel-visibility.mjs';
const viewKey=v=>JSON.stringify([v.position,v.forward,v.right,v.vertical,v.tanX,v.tanY,v.near,v.far]);
export function createVisibilityCache({maxViews=4}={}){
  if(!Number.isInteger(maxViews)||maxViews<1)throw Error('Invalid cache size');
  let gridRef=null,revision=null,size=-1;
  const views=new Map();
  const stats={hits:0,misses:0,invalidations:0,evictions:0,ddaQueries:0};
  function invalidate(){views.clear();gridRef=null;revision=null;size=-1;stats.invalidations++;}
  // A revision is mandatory. Caller must change it for every occupancy mutation,
  // including same-size replacement. Size and identity are additional guards.
  function bind(grid,view,minSamples,version){
    if(!(grid instanceof Map)||!Number.isSafeInteger(version)||version<0||!Number.isInteger(minSamples)||minSamples<1||minSamples>9)throw Error('Invalid cache context');
    if(gridRef!==grid||revision!==version||size!==grid.size){
      if(gridRef!==null)invalidate();
      gridRef=grid;revision=version;size=grid.size;
    }
    const key=viewKey(view)+'|'+minSamples;
    let bucket=views.get(key);
    if(bucket){views.delete(key);views.set(key,bucket);}
    else{
      if(views.size>=maxViews){views.delete(views.keys().next().value);stats.evictions++;}
      bucket=new Map();views.set(key,bucket);
    }
    return bucket;
  }
  function next(grid,color,view,minSamples=3,version=0){
    const bucket=bind(grid,view,minSamples,version);
    if(bucket.has(color)){stats.hits++;return bucket.get(color);}
    stats.misses++;
    let result=null;
    for(const v of grid.values())if(v.c===color){
      if(voxelVisibility(grid,v,view,{minSamples,earlyExit:true,onRay:()=>stats.ddaQueries++}).visible){result=v;break;}
    }
    bucket.set(color,result);return result;
  }
  return {next,invalidate,stats:()=>({...stats,cachedViews:views.size})};
}
