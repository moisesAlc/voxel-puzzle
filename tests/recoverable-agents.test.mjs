import test from 'node:test';
import assert from 'node:assert/strict';
import {planRecoverable,recoverableAgent} from '../src/cognitive-recoverable.mjs';
import {permutations,permuteObservation} from '../src/cognitive-calibration.mjs';
const o={status:'playing',activeSlots:4,slots:[null,null,null,null],states:[],stacks:[[{c:0,n:1},{c:1,n:2}],[{c:0,n:1},{c:2,n:3}],[],[]],legalStacks:[0,1],visible:[{id:'0',c:0},{id:'1',c:1}],remaining:8,camera:0,cameraCount:1};
test('distinct observable previews are permutation invariant at all horizons',()=>{for(let h=0;h<=5;h++){const a=planRecoverable(o,{horizon:h});for(const p of permutations([0,1,2,3])){const b=planRecoverable(permuteObservation(o,p),{horizon:h});assert.equal(p[b.choice],a.choice);}}});
test('identical previews use explicitly sampled ties',()=>{const x={...o,stacks:[[ {c:0,n:1}],[{c:0,n:1}],[],[]]};assert.equal(planRecoverable(x,{random:()=>0}).tieCount,2);assert.notEqual(planRecoverable(x,{random:()=>0}).choice,planRecoverable(x,{random:()=>.99}).choice);});
test('unknown supply is not invented and full commitment is penalized',()=>{const x={...o,slots:[{c:3,n:2},{c:3,n:2},{c:3,n:2},null],stacks:[[{c:0,n:1}],[{c:2,n:4}],[],[]]};for(let h=0;h<=5;h++){const r=planRecoverable(x,{horizon:h});assert.equal(r.choice,0);assert.equal(r.unseen,6);assert.ok(r.candidates.find(c=>c.i===1).uncertainty);assert.ok(r.candidates.find(c=>c.i===1).saturated);}});
test('bounded search, no mutation or hidden metadata dependence',()=>{for(let h=0;h<=5;h++){const before=JSON.stringify(o),r=planRecoverable(o,{horizon:h,maxNodes:1});assert.ok(r.nodes<=1);assert.equal(JSON.stringify(o),before);assert.deepEqual(recoverableAgent(h)({...o,hidden:1}),recoverableAgent(h)({...o,hidden:2}));}});
