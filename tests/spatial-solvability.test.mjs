import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {orbitCameras,findSpatialWitness,verifySpatialWitness,validateSpatialLevel} from '../src/spatial-solvability.mjs';
const model={colors:['red','blue'],voxels:[[0,0,1,0],[0,0,0,1]]};
const stacks=[[{c:1,n:1}],[{c:0,n:1}],[],[]],solution=[0,1];
const camera=z=>({position:[0,0,z],target:[0,0,0],aspect:1});
test('hidden color requires a different virtual camera',()=>{
  const r=findSpatialWitness(model,stacks,solution,{cameras:[camera(8),camera(-8)]});
  assert.equal(r.ok,true);assert.equal(r.certificate.actions[1].camera,1);
  assert.equal(verifySpatialWitness(model,stacks,r.certificate).ok,true);
});
test('limited views are unproven, not declared impossible',()=>{
  const r=findSpatialWitness(model,stacks,solution,{cameras:[camera(8)]});
  assert.equal(r.ok,false);assert.equal(r.status,'unproven');
});
test('search budget is bounded',()=>{
  const r=findSpatialWitness(model,stacks,solution,{cameras:[camera(8),camera(-8)],maxChecks:1});
  assert.equal(r.reason,'Search budget exhausted');assert.equal(r.checks,1);
});
test('reject invalid capacity totals and stack selections',()=>{
  assert.equal(findSpatialWitness(model,[[{c:1,n:2}],[],[],[]],[0]).reason,'Color capacity mismatch');
  assert.equal(findSpatialWitness(model,stacks,[2,1]).reason,'Empty stack');
});
test('replay rejects occluded, duplicated, wrong-color and truncated actions',()=>{
  const r=findSpatialWitness(model,stacks,solution,{cameras:[camera(8),camera(-8)]});
  for(const patch of [{camera:0},{voxel:'0,0,1'},{slot:4}]){
    const c=structuredClone(r.certificate);Object.assign(c.actions[1],patch);
    assert.equal(verifySpatialWitness(model,stacks,c).ok,false);
  }
  const d=structuredClone(r.certificate);d.actions.splice(2,0,{...d.actions[1]});
  assert.equal(verifySpatialWitness(model,stacks,d).ok,false);
  const t=structuredClone(r.certificate);t.actions.pop();
  assert.equal(verifySpatialWitness(model,stacks,t).ok,false);
});
test('sealed cavity remains unproven even with orbit cameras',()=>{
  const m={colors:['shell','core'],voxels:[]};
  for(let x=-2;x<=2;x++)for(let y=-2;y<=2;y++)for(let z=-2;z<=2;z++)if(Math.max(Math.abs(x),Math.abs(y),Math.abs(z))===2||(x===0&&y===0&&z===0))m.voxels.push([x,y,z,x===0&&y===0&&z===0?1:0]);
  const s=[[{c:1,n:1}],[{c:0,n:20},{c:0,n:20},{c:0,n:20}],[{c:0,n:20},{c:0,n:18}],[]];
  const r=findSpatialWitness(m,s,[0,1,1,1,2,2]);
  assert.equal(r.status,'unproven');assert.equal(r.collected,0);
});
test('orbit uses original grid center and deterministic camera positions',()=>{
  const m={colors:['red'],voxels:[[10,20,30,0],[12,22,32,0]]};
  const cameras=orbitCameras(m);
  assert.equal(cameras.length,60);assert.deepEqual(cameras[0].target,[11,21,31]);
  assert.deepEqual(cameras,orbitCameras(m));
});
const training=JSON.parse(readFileSync(new URL('../models/training.json',import.meta.url),'utf8'));
test('training model spatial witness deterministic and replayable',()=>{
  const before=JSON.stringify(training);
  for(const profile of ['easy','normal','hard','expert']){
    const r=validateSpatialLevel(training,{profile,seed:42});
    assert.equal(r.ok,true,JSON.stringify({profile,reason:r.reason}));
    assert.equal(r.collected,training.voxels.length);
    assert.deepEqual(r,validateSpatialLevel(training,{profile,seed:42}));
    assert.equal(verifySpatialWitness(training,r.stacks,r.certificate).ok,true);
  }
  assert.equal(JSON.stringify(training),before);
});
test('real heart model: report proof or bounded unproven result without false claims',()=>{
  const heart=JSON.parse(readFileSync(new URL('../models/heart.json',import.meta.url),'utf8'));
  const r=validateSpatialLevel(heart,{seed:1,aspect:.8,maxChecks:5000});
  if(r.ok)assert.equal(verifySpatialWitness(heart,r.stacks,r.certificate).ok,true);
  else assert.ok(['No visible matching voxel in sampled cameras','Search budget exhausted'].includes(r.reason),JSON.stringify(r));
  console.log('Heart spatial search:',r.status,r.collected??0,'/',heart.voxels.length,r.reason??'');
});
