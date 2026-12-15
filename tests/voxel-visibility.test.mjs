import test from 'node:test';
import assert from 'node:assert/strict';
import {createVoxelGrid,createView,firstVoxelOnRay,voxelVisibility,visibleVoxels,projectPoint,cellKey} from '../src/voxel-visibility.mjs';
const view=(position=[0,0,8],target=[0,0,0],extra={})=>createView({position,target,...extra});
const get=(g,x,y,z)=>g.get(cellKey(x,y,z));
test('front and rear voxels swap visibility when camera rotates',()=>{
  const g=createVoxelGrid([[0,0,1,0],[0,0,0,1]]);
  assert.equal(voxelVisibility(g,get(g,0,0,1),view()).visible,true);
  assert.equal(voxelVisibility(g,get(g,0,0,0),view()).visible,false);
  assert.equal(voxelVisibility(g,get(g,0,0,0),view([0,0,-8])).visible,true);
});
test('nonadjacent occluder blocks a complete face; removal reveals target',()=>{
  const g=createVoxelGrid([[0,0,2,0],[0,0,0,1]]);
  assert.equal(voxelVisibility(g,get(g,0,0,0),view()).maxSamples,0);
  g.delete('0,0,2');
  assert.equal(voxelVisibility(g,get(g,0,0,0),view()).maxSamples,9);
});
// Independent geometric oracle for the front face: intersect each ray with
// the occluder's z slab [1.5,2.5]. All sample y coordinates remain in its y slab.
function frontFaceExpected(cameraX){
  return [-.3,0,.3].filter(sampleX=>{
    const xAt=z=>cameraX+(sampleX-cameraX)*(8-z)/7.5;
    const endpoints=[xAt(1.5),xAt(2.5)];
    return Math.min(...endpoints)>.5||Math.max(...endpoints)<-.5;
  }).length*3;
}
test('original partial-face fixture is actually fully occluded from front',()=>{
  const g=createVoxelGrid([[0,0,0,1],[0,0,2,0]]);
  const r=voxelVisibility(g,get(g,0,0,0),view([1.6,0,8]));
  assert.equal(frontFaceExpected(1.6),0);
  assert.equal(r.faces.find(f=>f.normal[2]===1).visible,0);
  assert.equal(r.faces.find(f=>f.normal[0]===1).visible,9);
});
test('partial face visibility agrees with analytic slab intersection',()=>{
  const g=createVoxelGrid([[0,0,0,1],[0,0,2,0]]);
  for(const [x,expected] of [[0,0],[1.6,0],[2.4,3],[-2.4,3],[4.2,6],[6.5,9]]){
    assert.equal(frontFaceExpected(x),expected,'analytic fixture '+x);
    const r=voxelVisibility(g,get(g,0,0,0),view([x,0,8]));
    assert.equal(r.faces.find(f=>f.normal[2]===1).visible,expected,'DDA '+x);
  }
});
test('partial occlusion alone respects the exact threshold',()=>{
  // Adjacent side voxel suppresses side-face eligibility.
  // Its own occlusion does not cover the front face samples.
  const g=createVoxelGrid([[0,0,0,1],[0,0,2,0],[1,0,0,0]]);
  const v=get(g,0,0,0),camera=view([2.4,0,8]);
  const r=voxelVisibility(g,v,camera);
  assert.equal(r.maxSamples,3,JSON.stringify(r));
  assert.equal(voxelVisibility(g,v,camera,{minSamples:3}).visible,true);
  assert.equal(voxelVisibility(g,v,camera,{minSamples:4}).visible,false);
});
test('partial frustum clipping respects exact threshold independently',()=>{
  const g=createVoxelGrid([[0,0,0,0]]);
  const cropped=view([0,0,8],[.4,0,0],{fovY:5}),v=get(g,0,0,0);
  const r=voxelVisibility(g,v,cropped);
  assert.equal(r.maxSamples,3,JSON.stringify(r));
  assert.equal(voxelVisibility(g,v,cropped,{minSamples:3}).visible,true);
  assert.equal(voxelVisibility(g,v,cropped,{minSamples:4}).visible,false);
});
test('fully enclosed voxel and cavity behind a sealed shell are invisible',()=>{
  const voxels=[];for(let x=-2;x<=2;x++)for(let y=-2;y<=2;y++)for(let z=-2;z<=2;z++)if(Math.max(Math.abs(x),Math.abs(y),Math.abs(z))===2||(x===0&&y===0&&z===0))voxels.push([x,y,z,0]);
  const g=createVoxelGrid(voxels);
  for(const camera of [view(),view([8,2,3]),view([-8,3,-2])])assert.equal(voxelVisibility(g,get(g,0,0,0),camera).visible,false);
});
test('frustum excludes offscreen, behind, near and far points',()=>{
  const camera=view([0,0,8],[0,0,0],{near:1,far:10});
  assert.equal(projectPoint(camera,[0,0,0]).inFrame,true);
  assert.equal(projectPoint(camera,[20,0,0]).inFrame,false);
  for(const p of [[0,0,9],[0,0,7.5],[0,0,-3]])assert.equal(projectPoint(camera,p),null);
  const g=createVoxelGrid([[20,0,0,0]]);
  assert.equal(voxelVisibility(g,get(g,20,0,0),camera).visible,false);
});
test('aspect ratio changes horizontal frustum',()=>{
  assert.equal(projectPoint(view([0,0,8],[0,0,0],{aspect:.5}),[2,0,0]).inFrame,false);
  assert.equal(projectPoint(view([0,0,8],[0,0,0],{aspect:2}),[2,0,0]).inFrame,true);
});
test('back-facing and adjacent faces excluded',()=>{
  const g=createVoxelGrid([[0,0,0,0],[1,0,0,1]]);
  const r=voxelVisibility(g,get(g,0,0,0),view([8,0,8]));
  assert.ok(r.faces.every(f=>f.normal[0]!==1&&f.normal[2]!==-1));
});
test('DDA handles axis-aligned rays, negatives and nearest hit',()=>{
  const g=createVoxelGrid([[-2,0,0,0],[0,0,0,1],[2,0,0,2]]);
  assert.equal(firstVoxelOnRay(g,[-5,0,0],[4,0,0]).c,0);
  assert.equal(firstVoxelOnRay(g,[5,0,0],[-4,0,0]).c,2);
  assert.equal(firstVoxelOnRay(g,[-5,1,0],[5,1,0]),null);
  assert.equal(firstVoxelOnRay(g,[-5,0,0],[-3,0,0]),null);
});
test('DDA diagonal edge and corner ties skip zero-width contacts',()=>{
  const g=createVoxelGrid([[1,0,0,0],[1,1,0,1],[2,2,2,2]]);
  assert.equal(firstVoxelOnRay(g,[0,0,0],[2,2,0]).c,1);
  assert.equal(firstVoxelOnRay(g,[0,0,0],[3,3,3]).c,2);
});
test('boundary starts, interior starts and zero length',()=>{
  const g=createVoxelGrid([[0,0,0,0],[1,0,0,1]]);
  assert.equal(firstVoxelOnRay(g,[.5,0,0],[2,0,0]).c,1);
  assert.equal(firstVoxelOnRay(g,[.5,0,0],[-2,0,0]).c,0);
  assert.equal(firstVoxelOnRay(g,[0,0,0],[0,0,0]).c,0);
});
test('color filter, early exit, grid deletion and purity',()=>{
  const g=createVoxelGrid([[-1,0,0,0],[1,0,0,1]]);
  const before=JSON.stringify([...g]);
  assert.deepEqual(visibleVoxels(g,view(),{colors:[1]}).map(r=>r.voxel.c),[1]);
  assert.equal(voxelVisibility(g,get(g,1,0,0),view(),{earlyExit:true}).visible,true);
  assert.equal(JSON.stringify([...g]),before);
  const removed=get(g,1,0,0);g.delete('1,0,0');
  assert.equal(voxelVisibility(g,removed,view()).visible,false);
});
test('reject invalid inputs',()=>{
  assert.throws(()=>createVoxelGrid([[0,0,0,0],[0,0,0,1]]));
  assert.throws(()=>createView({position:[0,0,0],target:[0,0,0]}));
  assert.throws(()=>createView({position:[0,0,8],target:[0,0,0],aspect:0}));
  const g=createVoxelGrid([[0,0,0,0]]);
  assert.throws(()=>voxelVisibility(g,get(g,0,0,0),view(),{minSamples:0}));
});
