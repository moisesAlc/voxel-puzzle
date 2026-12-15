import test from 'node:test';
import assert from 'node:assert/strict';
import {createSimulator,restoreFullSnapshot} from '../src/gameplay-simulator.mjs';
import {makeSnapshot} from '../src/critical-decisions.mjs';
import {searchRiskBlocks} from '../src/risk-search.mjs';
import {searchForkBlocks,sampleTrajectory} from '../src/fork-analysis.mjs';
import {findSpatialWitness} from '../src/spatial-solvability.mjs';
const model={colors:['a','b'],voxels:[[0,0,1,0],[0,0,0,1],[0,0,-1,1]]},stacks=[[{c:1,n:2}],[{c:0,n:1}],[],[]],cameras=[8,-8].map(z=>({position:[0,0,z],target:[0,0,0]})),options={cameras,activeSlots:2,maxActions:100};
test('full snapshot frozen and fork independent',()=>{
 const s=createSimulator(model,stacks,options);s.step({type:'select',stack:0});const snap=s.snapshot();assert.ok(Object.isFrozen(snap)&&Object.isFrozen(snap.voxels[0])&&Object.isFrozen(snap.slots[0]));assert.throws(()=>{snap.slots[0].n=99;});const f=restoreFullSnapshot(snap);f.step({type:'rotate',camera:1});assert.equal(s.observe().camera,0);assert.equal(f.observe().camera,1);assert.throws(()=>restoreFullSnapshot(structuredClone(snap)));
});
test('fork matches replay at every step including rotation and removal',()=>{
 const s=createSimulator(model,stacks,{...options,cacheEnabled:true}),r=createSimulator(model,stacks,options);
 for(const a of [{type:'select',stack:0},{type:'rotate',camera:1},{type:'tick'},{type:'tick'},{type:'select',stack:1},{type:'tick'}]){
  const f=s.fork();assert.deepEqual(f.observe(),s.observe());assert.deepEqual(f.summary(),s.summary());assert.deepEqual(f.step(a),r.step(a));assert.deepEqual(s.step(a),r.history().at(-1)?{ok:true,status:r.summary().status,launches:r.history().at(-1).launches}:null);assert.deepEqual(f.summary(),r.summary());assert.deepEqual(f.observe(),r.observe());assert.deepEqual(f.history(),r.history());
 }
 assert.equal(s.summary().status,'won');
});
test('cache observation hits, fork inheritance and removal invalidation',()=>{
 const s=createSimulator(model,stacks,{...options,cacheEnabled:true});s.observe();s.observe();assert.equal(s.cacheStats().observationHits,1);const f=s.fork();f.observe();assert.equal(f.cacheStats().observationHits,1);f.step({type:'select',stack:0});f.step({type:'rotate',camera:1});f.observe();f.step({type:'tick'});const before=f.cacheStats().observationMisses;f.observe();assert.equal(f.cacheStats().observationMisses,before+1);assert.equal(s.summary().remaining,3);
});
test('terminal snapshot including policy stop preserved',()=>{const s=createSimulator(model,stacks,options);s.stop();assert.deepEqual(s.fork().summary(),s.summary());assert.equal(s.fork().step({type:'tick'}).ok,false);});
test('fixed fork DFS matches replay DFS and avoids false positives',()=>{
 const s=makeSnapshot(model,stacks,options);const a=searchRiskBlocks(s,{initialNodes:24,maxNodes:24,adaptive:false}),b=searchForkBlocks(s);for(const k of ['found','path','nodes','duplicates','expansions','maxReachedDepth'])assert.deepEqual(b[k],a[k]);assert.equal(b.found,false);
});
test('all four trajectory sources sample and retain independent prefixes',()=>{
 const m={colors:['a'],voxels:[[0,0,0,0],[1,0,0,0]]},q=[[{c:0,n:1},{c:0,n:1}],[],[],[]],p=findSpatialWitness(m,q,[0,0]);assert.ok(p.ok);
 for(const kind of ['random','greedy','strategic','reference']){const r=sampleTrajectory(m,q,{cameras:p.certificate.cameras,minSamples:p.certificate.minSamples,activeSlots:5},{kind,certificate:p.certificate,thresholds:[0,.5],maxActions:3000});assert.equal(r.status,'won');assert.ok(r.samples.length);assert.equal(r.samples[0].snapshot.summary.actions,0);}
});
