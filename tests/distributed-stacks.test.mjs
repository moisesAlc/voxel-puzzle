import test from 'node:test';
import assert from 'node:assert/strict';
import {createSimulator} from '../src/gameplay-simulator.mjs';
import {findSpatialWitness} from '../src/spatial-solvability.mjs';
import {temporalOpportunities,distributeWindows,verifyDistributedTrap,generateDistributedStacks} from '../src/distributed-stacks.mjs';
const model={colors:['a','b'],voxels:[[0,0,0,0],[1,0,0,0],[2,0,0,0],[3,0,0,0]]},stacks=[[{c:0,n:2}],[{c:0,n:2}],[],[]],cameras=[{position:[1.5,0,10],target:[1.5,0,0]}];
test('window assignment conserves demand and deterministic ordering',()=>{
 const q=Array.from({length:8},(_,i)=>({c:i%2,n:i+1})),w=[{start:0,indices:[1,2,3,4,5],phase:'early'}];
 const a=distributeWindows(q,w,1),b=distributeWindows(q,w,1);assert.deepEqual(a,b);const offsets=[0,0,0,0];assert.deepEqual(a.solution.map(p=>a.stacks[p][offsets[p]++]),q);assert.equal(a.plans[0].trap.length,5);assert.ok(!a.plans[0].trap.includes(a.plans[0].safe));
});
test('overlapping windows rejected',()=>{const q=Array.from({length:10},()=>({c:0,n:1}));assert.throws(()=>distributeWindows(q,[{start:0,indices:[1,2,3,4,5]},{start:4,indices:[5,6,7,8,9]}],1));});
test('opportunity reports phase and free spaces without changing simulation',()=>{
 const sim=createSimulator(model,stacks,{cameras});const before=sim.summary(),o=temporalOpportunities(sim);assert.equal(o.phase,'early');assert.equal(o.freeSlots,5);assert.deepEqual(o.buried,[]);assert.deepEqual(sim.summary(),before);
});
test('unburied model does not certify nonexistent distributed traps',()=>{
 const p=findSpatialWitness(model,stacks,[0,1],{cameras});assert.ok(p.ok);const r=generateDistributedStacks(model,{...p,stacks},{maxCandidates:1});assert.equal(r.ok,false);assert.equal(r.status,'unproven');
});
test('tampered trap and invalid baseline rejected',()=>{
 const p=findSpatialWitness(model,stacks,[0,1],{cameras});assert.ok(p.ok);assert.equal(verifyDistributedTrap(model,{...p,stacks},{phase:'early',prefix:[],loss:[{type:'select',stack:0}],win:[{type:'select',stack:1}]}),false);assert.equal(generateDistributedStacks(model,null).ok,false);
});
