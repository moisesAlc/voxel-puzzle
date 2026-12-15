import test from 'node:test';
import assert from 'node:assert/strict';
import {createSimulator} from '../src/gameplay-simulator.mjs';
import {findSpatialWitness} from '../src/spatial-solvability.mjs';
import {makeSnapshot} from '../src/critical-decisions.mjs';
import {mixedSearch,mixedKey,verifyOutcome,analyzeTemporal,sampleTemporal,temporalSummary} from '../src/temporal-analysis.mjs';
const model={colors:['a','b'],voxels:[[0,0,1,0],[0,0,0,1],[0,0,-1,1]]},stacks=[[{c:1,n:2}],[{c:0,n:1}],[],[]],cameras=[8,-8].map(z=>({position:[0,0,z],target:[0,0,0]})),options={cameras,activeSlots:2,maxActions:100};
test('mixed search can rotate and collect a winning continuation',()=>{
 const sim=createSimulator(model,stacks,options);sim.step({type:'select',stack:0});sim.step({type:'select',stack:1});
 const r=mixedSearch(sim,{maxNodes:100,maxDepth:8,maxRotations:1});assert.notEqual(r.win,null);assert.equal(r.block,null);
 const s=makeSnapshot(model,stacks,options,[{type:'select',stack:0},{type:'select',stack:1}]);assert.ok(verifyOutcome(s,r.win,'won'));assert.ok(r.win.some(a=>a.type==='rotate'));assert.ok(r.win.some(a=>a.type==='tick'));
});
test('mixed search respects node limits and does not declare false blocks',()=>{
 const sim=createSimulator(model,stacks,options),r=mixedSearch(sim,{maxNodes:1});assert.equal(r.nodes,1);assert.equal(r.block,null);assert.equal(sim.summary().actions,0);
});
test('mixed state identity changes after collection and camera rotation',()=>{
 const sim=createSimulator(model,stacks,options),a=mixedKey(sim.snapshot());sim.step({type:'select',stack:0});const b=mixedKey(sim.snapshot());sim.step({type:'rotate',camera:1});const c=mixedKey(sim.snapshot());sim.step({type:'tick'});assert.equal(new Set([a,b,c,mixedKey(sim.snapshot())]).size,4);
});
test('all witnesses replay and safe fixture yields no forced block',()=>{
 const s=makeSnapshot(model,stacks,options),r=analyzeTemporal(s,{mixedNodes:24,rolloutActions:100});
 assert.equal(r.branches.length,2);for(const b of r.branches){assert.equal(b.immediateBlock,false);for(const p of b.wins)assert.ok(verifyOutcome(s,[{type:'select',stack:b.stack},...p],'won'));}
});
test('five thresholds and source labels are deterministic; missing thresholds explicit',()=>{
 const m={colors:['a'],voxels:Array.from({length:5},(_,i)=>[i,0,0,0])},q=[[...Array.from({length:5},()=>({c:0,n:1}))],[],[],[]],p=findSpatialWitness(m,q,[0,0,0,0,0]);assert.ok(p.ok);
 const opts={cameras:p.certificate.cameras,minSamples:p.certificate.minSamples,activeSlots:5};
 const a=sampleTemporal(m,q,opts,{kind:'reference',certificate:p.certificate});
 assert.equal(a.samples.length,5);assert.deepEqual(a.samples.flatMap(s=>s.thresholds),[0,.2,.4,.6,.8]);assert.deepEqual(a.missedThresholds,[]);
 const b=sampleTemporal(m,q,opts,{kind:'random',maxActions:1});assert.ok(b.missedThresholds.length>=4);
});
test('empty risk denominator is null and phase counts preserved',()=>{
 const x=temporalSummary([{phase:'early',critical:false,tactical:false,strategicCandidate:false,branches:[]}]);assert.equal(x.recoveryLowerBound,null);assert.equal(x.phases.early.states,1);assert.equal(x.mixedNodes,0);
});
