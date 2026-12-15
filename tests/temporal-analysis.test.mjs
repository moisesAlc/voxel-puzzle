import test from 'node:test';
import assert from 'node:assert/strict';
import {createSimulator} from '../src/gameplay-simulator.mjs';
import {findSpatialWitness} from '../src/spatial-solvability.mjs';
import {makeSnapshot} from '../src/critical-decisions.mjs';
import {mixedSearch,mixedKey,verifyOutcome,replayEvidence,classifyTemporal,analyzeTemporal,sampleTemporal,temporalSummary} from '../src/temporal-analysis.mjs';
const model={colors:['a','b'],voxels:[[0,0,1,0],[0,0,0,1],[0,0,-1,1]]},stacks=[[{c:1,n:2}],[{c:0,n:1}],[],[]],cameras=[8,-8].map(z=>({position:[0,0,z],target:[0,0,0]})),options={cameras,activeSlots:2,maxActions:100};
// Two separated voxels, each inside only one narrow camera frustum.
// Separation prevents removing one from revealing the other at camera 0.
const rotationModel={colors:['a','b'],voxels:[[0,0,0,0],[6,0,0,1]]};
const rotationStacks=[[{c:0,n:1}],[{c:1,n:1}],[],[]];
const rotationOptions={activeSlots:2,maxActions:100,cameras:[
 {position:[0,0,8],target:[0,0,0],fovY:20},
 {position:[6,0,8],target:[6,0,0],fovY:20}
]};
const rotationPrefix=[{type:'select',stack:0},{type:'select',stack:1}];
function rotationFixture(){
 const sim=createSimulator(rotationModel,rotationStacks,rotationOptions);
 for(const a of rotationPrefix)assert.ok(sim.step(a).ok);
 return sim;
}
test('mixed search can rotate and collect a winning continuation',()=>{
 const sim=rotationFixture();
 assert.deepEqual(sim.observe().visible.map(v=>v.id),['0,0,0']);
 const r=mixedSearch(sim,{maxNodes:100,maxDepth:8,maxRotations:1});assert.notEqual(r.win,null);assert.equal(r.block,null);
 const s=makeSnapshot(rotationModel,rotationStacks,rotationOptions,rotationPrefix);
 assert.ok(verifyOutcome(s,r.win,'won'));assert.ok(r.win.some(a=>a.type==='rotate'));assert.ok(r.win.some(a=>a.type==='tick'));
 assert.equal(replayEvidence(s,r.win).collected,2);
});
test('rotation mandatory: no selectable collectors remain and fixed-camera ticks reach a geometric fixed point',()=>{
 const sim=rotationFixture();assert.deepEqual(sim.observe().legalStacks,[]);
 const first=sim.step({type:'tick'});assert.equal(first.launches.length,1);
 assert.equal(sim.summary().remaining,1);
 const before=sim.snapshot();assert.deepEqual(sim.observe().visible,[]);assert.deepEqual(sim.observe().legalStacks,[]);
 assert.ok(sim.observe().states.includes('waiting-rotation'));
 for(let i=0;i<3;i++)assert.deepEqual(sim.step({type:'tick'}).launches,[]);
 const after=sim.snapshot();for(const k of ['voxels','columns','slots','camera'])assert.deepEqual(after[k],before[k]);
 assert.equal(sim.summary().status,'playing');
 const noRotation=mixedSearch(rotationFixture(),{maxNodes:100,maxDepth:8,maxRotations:0});
 assert.equal(noRotation.win,null);assert.equal(noRotation.block,null);assert.equal(noRotation.frontierRemaining,0);assert.equal(noRotation.depthCuts,0);
 // The only remaining productive action requires changing camera: all piles
 // are empty, idle ticks preserve geometry, and no active color can be collected.
 assert.ok(sim.step({type:'rotate',camera:1}).ok);assert.deepEqual(sim.observe().visible.map(v=>v.id),['6,0,0']);
 assert.equal(sim.step({type:'tick'}).status,'won');
});
test('replay evidence rejects idle ticks and verifies chronological collection before later selection',()=>{
 const s=makeSnapshot(rotationModel,rotationStacks,rotationOptions);
 const idle=replayEvidence(s,[{type:'tick'},{type:'select',stack:0}]);
 assert.equal(idle.collected,0);assert.equal(idle.selectionAfterCollection,false);
 const reversed=replayEvidence(s,[...rotationPrefix,{type:'tick'}]);
 assert.equal(reversed.collected,1);assert.equal(reversed.selectionAfterCollection,false);
 const productive=replayEvidence(s,[{type:'select',stack:0},{type:'tick'},{type:'select',stack:1}]);
 assert.equal(productive.collected,1);assert.equal(productive.productiveTicks,1);assert.equal(productive.selectionAfterCollection,true);
 assert.equal(replayEvidence(s,[{type:'rotate',camera:0}]).ok,false);
});
test('strategic classification requires verified delayed collection and distinguishes observed contrast',()=>{
 const good={stack:0,immediatelyFillable:true,winWitness:[],blockWitness:null,delayedCollection:false};
 const bad={stack:1,immediatelyFillable:true,winWitness:[],blockWitness:[{type:'tick'},{type:'select',stack:2}],delayedCollection:false};
 const a=classifyTemporal([good,bad]);assert.equal(a.critical,true);assert.equal(a.strategicCandidate,false);
 const b=classifyTemporal([good,{...bad,delayedCollection:true}]);assert.equal(b.strategicCandidate,true);assert.equal(b.strategicContrast,true);assert.equal(b.recoverable,1);
 const c=classifyTemporal([{...good,blockWitness:[]},{...bad,delayedCollection:true}]);assert.equal(c.strategicCandidate,true);assert.equal(c.strategicContrast,false);
 const d=classifyTemporal([good,{...bad,immediatelyFillable:false,delayedCollection:true}]);assert.equal(d.tactical,true);assert.equal(d.strategicCandidate,false);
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
