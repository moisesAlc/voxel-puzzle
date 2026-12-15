// GP-13.5: deterministic, discrete-action headless simulation.
// No renderer, wall clock, random policy or privileged agent observations.
import {createVoxelGrid,createView,visibleVoxels,cellKey} from './voxel-visibility.mjs';
import {selectTop,visibleStacks,SLOT_COUNT,MAX_ACTIVE_SLOTS} from './four-stacks.mjs';
import {spatialCollectionStep,acknowledgeArrival} from './spatial-collection.mjs';
import {assessProgress,PROGRESS} from './spatial-progress.mjs';
import {createVisibilityCache} from './visibility-cache.mjs';
import {orbitCameras,verifySpatialWitness} from './spatial-solvability.mjs';
const copy=x=>structuredClone(x);
const freeze=x=>{if(x&&typeof x==='object'&&!Object.isFrozen(x)){for(const v of Object.values(x))freeze(v);Object.freeze(x);}return x;};
const trustedSnapshots=new WeakSet(),cacheSeeds=new WeakMap();
// Full-state snapshots are trusted in-process objects, not untrusted save files.
export function restoreFullSnapshot(snapshot,{cacheEnabled=true}={}){
 if(!trustedSnapshots.has(snapshot))throw Error('Untrusted full snapshot');
 return createSimulator(null,null,{...snapshot.options,cacheEnabled},snapshot);
}
const terminal=new Set(['won','blocked','invalid','budget-exhausted','policy-stopped']);
export function createSimulator(model,stacks,{cameras=orbitCameras(model,{aspect:.8}),minSamples=3,maxActions=10000,initialCamera=0,activeSlots=SLOT_COUNT,cacheEnabled=false}={},restored=null){
 if(restored&&!trustedSnapshots.has(restored))throw Error('Untrusted full snapshot');
 if(restored&&JSON.stringify({cameras,minSamples,maxActions,initialCamera,activeSlots})!==JSON.stringify(restored.options))throw Error('Snapshot settings mismatch');
 if(!Array.isArray(cameras)||!cameras.length||!Number.isInteger(initialCamera)||initialCamera<0||initialCamera>=cameras.length||!Number.isSafeInteger(maxActions)||maxActions<1)throw Error('Invalid simulation settings');
 if(!Number.isInteger(activeSlots)||activeSlots<2||activeSlots>MAX_ACTIVE_SLOTS)throw Error('Invalid active slot limit');
 const specs=copy(cameras),views=specs.map(createView);
 let grid=createVoxelGrid(restored?restored.voxels:model.voxels),columns=copy(restored?restored.columns:stacks),slots=restored?copy(restored.slots):Array(Math.max(SLOT_COUNT,activeSlots)).fill(null),camera=restored?restored.camera:initialCamera;
 const initial=restored?restored.initial:grid.size;
 if(!initial)throw Error('Empty model');
 let status=restored?restored.status:'playing',progress,log=restored?copy(restored.history):[],rotationPending=restored?restored.rotationPending:false;
 const progressCache=cacheEnabled?createVisibilityCache({maxViews:8}):null;
 const visibleCache=new Map(restored&&cacheEnabled?copy(cacheSeeds.get(restored)??[]):[]);let visibleGrid=grid;
 const cacheCounters={observationHits:0,observationMisses:0};
 const counters=restored?copy(restored.counters):{actions:0,selections:0,rotations:0,usefulRotations:0,ticks:0,idleTicks:0,collected:0,completedCollectors:0,maxOccupied:0,occupiedSum:0,waitingRotationSum:0,waitingExposureSum:0};
 function refresh(){
   progress=assessProgress(grid,slots,columns,views[camera],{minSamples,...(progressCache?{cache:progressCache}:{})});
   if([PROGRESS.WON,PROGRESS.BLOCKED,PROGRESS.INVALID].includes(progress.status))status=progress.status;
   else if(activeSlots<slots.length&&slots.slice(0,activeSlots).every(s=>s?.n>0)&&!slots.some(s=>s?.pending>0)&&progress.states.slice(0,activeSlots).every(s=>s==='waiting-exposure')){status='blocked';progress={...progress,reason:'All enabled slots occupied; no active color has an exposed voxel'};}
   else if(counters.actions>=maxActions)status='budget-exhausted';
 }
 if(restored)progress=copy(restored.progress);else refresh();
 function summary(){
   return {...counters,activeSlots,playerActions:counters.selections+counters.rotations,meanOccupancyFraction:counters.actions?counters.occupiedSum/(counters.actions*activeSlots):0,remaining:grid.size,meanOccupied:counters.actions?counters.occupiedSum/counters.actions:0,meanWaitingRotation:counters.actions?counters.waitingRotationSum/counters.actions:0,meanWaitingExposure:counters.actions?counters.waitingExposureSum/counters.actions:0,collectionFraction:(initial-grid.size)/initial,status,reason:status==='budget-exhausted'?'Action budget exhausted':status==='policy-stopped'?'Policy stopped':progress.reason};
 }
 // Policy observation: only current visible voxels, three previews per pile,
 // active slots, current camera and camera count; no hidden geometry or proof.
 // Progress status can contain engine-derived exposure information, equivalent
 // to the existing collector-state indicators, not hidden positions/colors.
 // GP-13.8.4.2-hotfix.1: synchronize before both reading and exporting cache.
 function synchronizeVisibilityCache(){
   if(visibleGrid!==grid){visibleCache.clear();visibleGrid=grid;}
 }
 function visible(){
   synchronizeVisibilityCache();
   if(cacheEnabled&&visibleCache.has(camera)){cacheCounters.observationHits++;return visibleCache.get(camera);}
   cacheCounters.observationMisses++;
   const result=visibleVoxels(grid,views[camera],{minSamples}).map(({voxel:v})=>({id:cellKey(v.x,v.y,v.z),c:v.c}));
   if(cacheEnabled){if(visibleCache.size>=8)visibleCache.delete(visibleCache.keys().next().value);visibleCache.set(camera,result);}
   return result;
 }
 function observe(){
   return copy({status,camera,cameraCount:views.length,activeSlots,slots:slots.slice(0,activeSlots),stacks:visibleStacks(columns),states:progress.states.slice(0,activeSlots),remaining:grid.size,visible:visible(),legalStacks:slots.slice(0,activeSlots).includes(null)?columns.flatMap((s,i)=>s.length?[i]:[]):[]});
 }
 function step(action){
   if(terminal.has(status))return {ok:false,reason:'Terminal simulation',status};
   let launches=[];
   if(action?.type==='select'){
     if(!slots.slice(0,activeSlots).includes(null))return {ok:false,reason:'No free slot',status};
     const r=selectTop(columns,slots,action.stack);
     if(!r.ok)return {ok:false,reason:r.reason,status};
     columns=r.stacks;slots=r.slots;counters.selections++;
   }else if(action?.type==='rotate'){
     if(!Number.isInteger(action.camera)||action.camera<0||action.camera>=views.length||action.camera===camera)return {ok:false,reason:'Invalid rotation',status};
     camera=action.camera;counters.rotations++;rotationPending=true;
   }else if(action?.type==='tick'){
     const r=spatialCollectionStep(grid,slots,views[camera],{minSamples,perSlot:1});
     grid=r.grid;slots=r.slots;launches=r.launches;
     // Collection returns a new Map. Invalidate immediately, even when the
     // next operation is snapshot/fork rather than observe.
     synchronizeVisibilityCache();
     // Instant arrivals are the headless abstraction. Same capacity and slot
     // semantics as GP-12.5, but no real-time flight overlap.
     for(const a of launches){
       slots=acknowledgeArrival(slots,a.slot);
       if(!slots[a.slot])counters.completedCollectors++;
     }
     counters.ticks++;counters.collected+=launches.length;
     if(!launches.length)counters.idleTicks++;
     else if(rotationPending){counters.usefulRotations++;rotationPending=false;}
   }else return {ok:false,reason:'Unknown action',status};
   counters.actions++;
   refresh();
   const occupied=slots.filter(Boolean).length;
   counters.maxOccupied=Math.max(counters.maxOccupied,occupied);
   counters.occupiedSum+=occupied;
   counters.waitingRotationSum+=progress.states.filter(s=>s==='waiting-rotation').length;
   counters.waitingExposureSum+=progress.states.filter(s=>s==='waiting-exposure').length;
   log.push({action:copy(action),launches:copy(launches),status});
   return {ok:true,status,launches:copy(launches)};
 }
 function stop(){if(!terminal.has(status))status='policy-stopped';return summary();}
 function snapshot(){
   synchronizeVisibilityCache();
   const s=freeze(copy({version:2,options:{cameras:specs,minSamples,maxActions,initialCamera,activeSlots},voxels:[...grid.values()].map(v=>[v.x,v.y,v.z,v.c]),columns,slots,camera,initial,status,progress,counters,history:log,rotationPending}));
   trustedSnapshots.add(s);if(cacheEnabled)cacheSeeds.set(s,copy([...visibleCache]));return s;
 }
 // Fork isolates mutable grid/slots/log. Copy already computed observation
 // results only when geometry and view settings are identical.
 function fork(){
   return restoreFullSnapshot(snapshot(),{cacheEnabled});
 }
 return {observe,step,summary,stop,history:()=>copy(log),snapshot,fork,cacheStats:()=>({...cacheCounters,progress:progressCache?.stats()??null})};
}
// A bounded driver. Invalid policy actions stop explicitly, not as defeats.
export function simulateGame(model,stacks,policy,options={}){
 if(typeof policy!=='function')throw Error('Invalid policy');
 const sim=createSimulator(model,stacks,options);
 while(!terminal.has(sim.summary().status)){
   const action=policy(sim.observe());
   if(!action){sim.stop();break;}
   const r=sim.step(action);if(!r.ok){sim.stop();return {...sim.summary(),policyError:r.reason,history:sim.history()};}
 }
 return {...sim.summary(),history:sim.history()};
}
// The reference agent alone may use the certificate. Each collection must
// match the recorded voxel AND slot; replay through actual simulation steps.
export function replayCertificate(model,stacks,certificate,{activeSlots=SLOT_COUNT}={}){
 const proof=verifySpatialWitness(model,stacks,certificate);
 if(!proof.ok)return {ok:false,reason:proof.reason};
 const sim=createSimulator(model,stacks,{cameras:certificate.cameras,minSamples:certificate.minSamples,maxActions:certificate.actions.length*2+1,activeSlots});
 let camera=0;
 for(const a of certificate.actions){
   if(a.type==='select'){
     const r=sim.step({type:'select',stack:a.stack});if(!r.ok)return {ok:false,reason:r.reason};
   }else{
     if(a.camera!==camera){const r=sim.step({type:'rotate',camera:a.camera});if(!r.ok)return {ok:false,reason:r.reason};camera=a.camera;}
     const r=sim.step({type:'tick'});
     if(!r.ok||r.launches.length!==1||r.launches[0].voxel!==a.voxel||r.launches[0].slot!==a.slot)return {ok:false,reason:'Replay divergence'};
   }
 }
 const metrics=sim.summary();
 return {ok:metrics.status==='won',metrics,history:sim.history()};
}
