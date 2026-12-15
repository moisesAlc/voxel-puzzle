import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createVoxelGrid,createView} from '../src/voxel-visibility.mjs';
import {selectTop} from '../src/four-stacks.mjs';
import {validateSpatialLevel} from '../src/spatial-solvability.mjs';
import {spatialCollectionStep,collectorStates,acknowledgeArrival,COLLECTOR_STATES as S} from '../src/spatial-collection.mjs';
const view=(z=8)=>createView({position:[0,0,z],target:[0,0,0]});
const slots=(...s)=>[...s,...Array(5-s.length).fill(null)];
test('hidden color does not launch or decrement until rotation',()=>{
  const g=createVoxelGrid([[0,0,1,0],[0,0,0,1]]),s=slots({c:1,n:1});
  const a=spatialCollectionStep(g,s,view());
  assert.equal(a.launches.length,0);assert.equal(a.slots[0].n,1);assert.equal(a.states[0],S.WAITING_ROTATION);
  const b=spatialCollectionStep(a.grid,a.slots,view(-8));
  assert.deepEqual(b.launches,[{slot:0,voxel:'0,0,0',c:1}]);assert.equal(b.states[0],S.FINISHING);
  assert.equal(b.slots[0].n,0);assert.equal(b.slots[0].pending,1);
  assert.equal(acknowledgeArrival(b.slots,0)[0],null);
  assert.equal(g.size,2);assert.deepEqual(s[0],{c:1,n:1});
});
test('buried color waits for exposure; empty slot is distinct',()=>{
  const voxels=[];for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)voxels.push([x,y,z,x===0&&y===0&&z===0?1:0]);
  const g=createVoxelGrid(voxels),s=slots({c:1,n:1});
  assert.deepEqual(collectorStates(g,s,view()),[S.WAITING_EXPOSURE,S.EMPTY,S.EMPTY,S.EMPTY,S.EMPTY]);
  g.delete('0,0,1');
  assert.equal(collectorStates(g,s,view())[0],S.COLLECTING);
});
test('multiple active collectors cannot duplicate a voxel and recheck occlusion',()=>{
  const g=createVoxelGrid([[0,0,1,0],[0,0,0,1]]),s=slots({c:0,n:1},{c:1,n:1},{c:1,n:1});
  const r=spatialCollectionStep(g,s,view());
  assert.deepEqual(r.launches.map(a=>a.voxel),['0,0,1','0,0,0']);
  assert.equal(r.slots[2].n,1);assert.equal(r.grid.size,0);
});
test('batch removes only eligible voxels and observes capacity and rate',()=>{
  const g=createVoxelGrid([[0,0,2,0],[0,0,1,0],[0,0,0,0]]);
  const r=spatialCollectionStep(g,slots({c:0,n:2}),view(),{perSlot:3});
  assert.deepEqual(r.launches.map(a=>a.voxel),['0,0,2','0,0,1']);
  assert.equal(r.grid.size,1);assert.equal(r.slots[0].pending,2);
  const s=acknowledgeArrival(r.slots,0);assert.equal(s[0].pending,1);
  assert.equal(acknowledgeArrival(s,0)[0],null);
  assert.throws(()=>acknowledgeArrival(s,1));
});
test('arrival while collector still needs voxels preserves slot',()=>{
  const g=createVoxelGrid([[0,0,0,0]]);
  const r=spatialCollectionStep(g,slots({c:0,n:2}),view());
  assert.deepEqual(acknowledgeArrival(r.slots,0)[0],{c:0,n:1,pending:0});
});
test('offscreen voxels never decrement capacity',()=>{
  const g=createVoxelGrid([[20,0,0,0]]);
  const r=spatialCollectionStep(g,slots({c:0,n:1}),view());
  assert.equal(r.launches.length,0);assert.equal(r.slots[0].n,1);
});
test('invalid inputs rejected',()=>{
  const g=createVoxelGrid([[0,0,0,0]]);
  assert.throws(()=>spatialCollectionStep(g,slots({c:0,n:-1}),view()));
  assert.throws(()=>spatialCollectionStep(g,slots({c:0,n:1}),view(),{perSlot:4}));
  assert.throws(()=>collectorStates(g,[],view()));
});
test('Heart certificate is mandatory and replays through the new collection module',()=>{
  const model=JSON.parse(readFileSync(new URL('../models/heart.json',import.meta.url),'utf8'));
  const result=validateSpatialLevel(model,{seed:1,aspect:.8,maxChecks:5000});
  assert.equal(result.ok,true,JSON.stringify({reason:result.reason}));
  let grid=createVoxelGrid(model.voxels),columns=result.stacks,active=slots(),collected=0;
  const views=result.certificate.cameras.map(createView);
  for(const a of result.certificate.actions){
    if(a.type==='select'){
      const selected=selectTop(columns,active,a.stack);assert.equal(selected.ok,true);
      columns=selected.stacks;active=selected.slots;
    }else{
      const step=spatialCollectionStep(grid,active,views[a.camera],{minSamples:result.certificate.minSamples});
      assert.equal(step.launches.length,1);
      assert.equal(step.launches[0].voxel,a.voxel);assert.equal(step.launches[0].slot,a.slot);
      grid=step.grid;active=acknowledgeArrival(step.slots,a.slot);collected++;
    }
  }
  assert.equal(collected,951);assert.equal(grid.size,0);assert.ok(columns.every(s=>!s.length));assert.ok(active.every(s=>s===null));
  console.log('Heart GP-12.5 collection replay:',collected,'/',model.voxels.length,'camera checks:',result.checks);
});
