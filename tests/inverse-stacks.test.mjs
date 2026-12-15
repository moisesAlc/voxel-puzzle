import test from 'node:test';
import assert from 'node:assert/strict';
import {dependencyGraph,inspectDeadlock,minimalInverseFixture,certifyInverse,inverseWindows,generateInverseStacks} from '../src/inverse-stacks.mjs';
import {createSimulator} from '../src/gameplay-simulator.mjs';
test('inverse fixture proves five-slot block and distinct productive winning alternative',()=>{
 const q=minimalInverseFixture();assert.equal(q.trap.blocked.occupied,5);assert.ok(q.trap.blocked.proven);assert.ok(q.trap.strategic);assert.equal(q.trap.evidence.collected,1);assert.ok(q.trap.evidence.selectionAfterCollection);
});
test('inverse graph tracks enclosed colors and face-exposure edges',()=>{
 const g=dependencyGraph(Array.from({length:27},(_,i)=>[i%3,Math.floor(i/3)%3,Math.floor(i/9),i===13?1:0]),Array.from({length:5},()=>({c:1,n:1})));
 assert.equal(g.exposed[1],undefined);assert.equal(g.edges.filter(e=>e.to==='1,1,1').length,6);assert.ok(g.fullWaiting);
});
test('inverse fixture rejects tampered losing path',()=>{const q=minimalInverseFixture();assert.equal(certifyInverse(q.model,q,[],q.trap.loss.slice(0,-1),q.trap.win),null);});
test('five-slot pressure alone is not proof of block',()=>{const q=minimalInverseFixture(),s=createSimulator(q.model,q.stacks,{cameras:q.certificate.cameras});assert.equal(inspectDeadlock(s).proven,false);});
test('inverse assignment keeps enabling demand separate and queue intact',()=>{const q=Array.from({length:7},(_,i)=>({c:i,n:1})),d=inverseWindows(q,[{start:0,end:6,indices:[2,3,4,5,6]}]),offset=[0,0,0,0];assert.deepEqual(d.solution.map(p=>d.stacks[p][offset[p]++]),q);assert.equal(d.solution[0],0);assert.ok(d.plans[0].risk.every(p=>p!==0));});
test('invalid baseline is rejected',()=>assert.equal(generateInverseStacks({},null).ok,false));
