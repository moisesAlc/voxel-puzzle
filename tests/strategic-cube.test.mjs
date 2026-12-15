import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {generateStrategicCube,generateStrategicPuzzle,QUOTAS} from '../src/strategic-cube.mjs';
import {layerOf,analyzeDependencies,traceExposure} from '../src/strategic-dependencies.mjs';
import {verifySpatialWitness} from '../src/spatial-solvability.mjs';
test('exact cube and layer quotas across deterministic seeds',()=>{
 for(const seed of [0,1,42,4294967295]){
  const m=generateStrategicCube(seed),counts=Array.from({length:8},()=>Array(4).fill(0));
  assert.equal(m.voxels.length,343);assert.equal(new Set(m.voxels.map(v=>v.slice(0,3).join(','))).size,343);
  for(const [x,y,z,c] of m.voxels){assert.ok([x,y,z].every(v=>Number.isInteger(v)&&Math.abs(v)<=3));counts[c][layerOf(x,y,z)]++;}
  assert.deepEqual(counts,QUOTAS);assert.deepEqual(m,generateStrategicCube(seed));
  const d=analyzeDependencies(m);assert.deepEqual(d.hiddenColors,[6,7]);
  assert.equal(d.exposed.reduce((s,n)=>s+n,0),218);
 }
 assert.notDeepEqual(generateStrategicCube(1).voxels,generateStrategicCube(42).voxels);
});
test('asymmetric regions and cross-color outward contacts',()=>{
 const m=generateStrategicCube(1),map=new Map(m.voxels.map(v=>[v.slice(0,3).join(','),v[3]]));
 for(const axis of [0,1,2])assert.ok(m.voxels.some(v=>{const p=v.slice(0,3);p[axis]*=-1;return map.get(p.join(','))!==v[3];}));
 const d=analyzeDependencies(m);
 assert.equal(d.regions.reduce((n,r)=>n+r.size,0),343);
 assert.ok(d.outwardContacts.some(row=>row[6]>0));assert.ok(d.outwardContacts.some(row=>row[7]>0));
});
test('reference JSON matches deterministic generator',()=>{
 const m=JSON.parse(readFileSync(new URL('../models/strategic-cube.json',import.meta.url),'utf8'));
 assert.deepEqual(m,generateStrategicCube(1));
});
test('invalid model seeds rejected',()=>{for(const seed of [-1,1.5,4294967296,NaN])assert.throws(()=>generateStrategicCube(seed));});
test('canonical strategic cube has a mandatory replayable certificate',()=>{
 const p=generateStrategicPuzzle();
 assert.equal(p.ok,true,JSON.stringify({reason:p.reason}));
 assert.equal(verifySpatialWitness(p.model,p.stacks,p.certificate).ok,true);
 assert.equal(p.certificate.actions.filter(a=>a.type==='collect').length,343);
 assert.equal(p.exposureEvents.length,125);
 assert.ok(p.exposureEvents.some(e=>e.from!==e.to&&e.to===6));
 assert.deepEqual(traceExposure(p.model,p.certificate),p.exposureEvents);
 console.log('Strategic cube:',p.status,p.method,'343 / 343; camera checks:',p.checks,'exposure events:',p.exposureEvents.length);
});
test('collector seed independent of geometry and deterministic proof',()=>{
 const a=generateStrategicPuzzle({modelSeed:1,collectorSeed:42});
 assert.equal(a.ok,true,a.reason);assert.deepEqual(a.model,generateStrategicCube(1));
 assert.deepEqual(a,generateStrategicPuzzle({modelSeed:1,collectorSeed:42}));
});
test('bounded search cannot falsely certify a puzzle',()=>{
 const p=generateStrategicPuzzle({maxChecks:1});assert.equal(p.ok,false);assert.equal(p.status,'unproven');assert.equal(p.certificate,undefined);
});
