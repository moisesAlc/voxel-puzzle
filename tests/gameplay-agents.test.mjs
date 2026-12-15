import test from 'node:test';
import assert from 'node:assert/strict';
import {createAgent,runAgent,seededRandom} from '../src/gameplay-agents.mjs';
import {findSpatialWitness} from '../src/spatial-solvability.mjs';
const model={colors:['red','blue'],voxels:[[0,0,1,0],[0,0,0,1]]};
const stacks=[[{c:1,n:1}],[{c:0,n:1}],[],[]];
const cameras=[8,-8].map(z=>({position:[0,0,z],target:[0,0,0]}));
const observation={status:'playing',camera:0,cameraCount:2,slots:[null,null,null,null,null],states:Array(5).fill('empty'),remaining:2,visible:[{id:'0,0,1',c:0}],stacks,legalStacks:[0,1]};
test('random seed reproducible and invalid seeds rejected',()=>{const a=seededRandom(42),b=seededRandom(42);assert.deepEqual(Array.from({length:20},a),Array.from({length:20},b));assert.throws(()=>seededRandom(-1));});
test('greedy prefers immediately fillable collector',()=>assert.deepEqual(createAgent('greedy')(observation),{type:'select',stack:1}));
test('strategic reserves final slot if no known completion',()=>{
 const o=structuredClone(observation);o.slots=[{c:1,n:2},{c:1,n:2},{c:1,n:2},{c:1,n:2},null];o.states=['waiting-exposure','waiting-exposure','waiting-exposure','waiting-exposure','empty'];o.stacks=[[{c:0,n:2}],[],[],[]];o.legalStacks=[0];
 assert.deepEqual(createAgent('strategic')(o),{type:'rotate',camera:1});
});
test('all policies accept observation only and do not mutate it',()=>{
 for(const kind of ['random','greedy','strategic']){const o=structuredClone(observation),before=structuredClone(o);const a=createAgent(kind,{seed:1})(o);assert.ok(['select','rotate','tick'].includes(a.type));assert.deepEqual(o,before);}
 assert.throws(()=>createAgent('reference'));
});
test('agents deterministic on identical game and seed',()=>{
 for(const kind of ['random','greedy','strategic']){const a=runAgent(kind,model,stacks,{cameras,seed:7,maxActions:80});const b=runAgent(kind,model,stacks,{cameras,seed:7,maxActions:80});assert.deepEqual(a,b);assert.notEqual(a.status,'invalid');assert.equal(a.policyError,undefined);}
});
test('greedy and strategic solve simple rotation fixture',()=>{
 for(const kind of ['greedy','strategic']){const r=runAgent(kind,model,stacks,{cameras,maxActions:80});assert.equal(r.status,'won');assert.equal(r.collected,2);}
});
test('reference replays certificate, invalid certificate fails',()=>{
 const p=findSpatialWitness(model,stacks,[0,1],{cameras});assert.equal(p.ok,true);
 assert.equal(runAgent('reference',model,stacks,{certificate:p.certificate}).status,'won');
 assert.equal(runAgent('reference',model,stacks,{certificate:{}}).status,'invalid');
});
test('ordinary agents ignore certificate input',()=>{
 const a=runAgent('random',model,stacks,{cameras,seed:7,maxActions:80});
 assert.deepEqual(a,runAgent('random',model,stacks,{cameras,seed:7,maxActions:80,certificate:{secret:'ignored'}}));
});
