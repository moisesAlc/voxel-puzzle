import test from 'node:test';
import assert from 'node:assert/strict';
import {createSimulator,replayCertificate} from '../src/gameplay-simulator.mjs';
import {findSpatialWitness} from '../src/spatial-solvability.mjs';
import {runAgent} from '../src/gameplay-agents.mjs';
import {summarizeSensitivity} from '../src/slot-sensitivity.mjs';
const model={colors:['a'],voxels:Array.from({length:6},(_,i)=>[i,0,0,0])};
const stacks=[[...Array.from({length:6},()=>({c:0,n:1}))],[],[],[]];
const cameras=[{position:[2,0,20],target:[2,0,0]}];
test('enabled slots constrain selection and observation for every limit',()=>{
 for(const activeSlots of [2,3,4,5]){
  const s=createSimulator(model,stacks,{cameras,activeSlots});
  for(let i=0;i<activeSlots;i++)assert.ok(s.step({type:'select',stack:0}).ok);
  assert.equal(s.observe().slots.length,activeSlots);assert.equal(s.observe().states.length,activeSlots);
  assert.deepEqual(s.observe().legalStacks,[]);assert.equal(s.step({type:'select',stack:0}).ok,false);
  assert.equal(s.summary().maxOccupied,activeSlots);assert.equal(s.summary().meanOccupancyFraction,(activeSlots+1)/(2*activeSlots));
  assert.equal(s.step({type:'tick'}).launches.length,activeSlots);assert.ok(s.observe().legalStacks.length);
 }
});
test('invalid limits rejected; default equals explicit five',()=>{
 for(const activeSlots of [0,1,6,2.5,NaN])assert.throws(()=>createSimulator(model,stacks,{cameras,activeSlots}));
 assert.deepEqual(createSimulator(model,stacks,{cameras}).observe(),createSimulator(model,stacks,{cameras,activeSlots:5}).observe());
});
test('buried active colors block exactly when enabled slots fill',()=>{
 const voxels=[];for(let x=-2;x<=2;x++)for(let y=-2;y<=2;y++)for(let z=-2;z<=2;z++)voxels.push([x,y,z,y===0&&Math.abs(x)<=1&&Math.abs(z)<=1&&!(x===0&&z===0)?1:0]);
 for(const activeSlots of [2,3,4,5]){
  const s=createSimulator({colors:['shell','core'],voxels},[[{c:1,n:2},{c:1,n:2},{c:1,n:2},{c:1,n:1},{c:1,n:1}],[...Array.from({length:5},()=>({c:0,n:20})),{c:0,n:17}],[],[]],{activeSlots,cameras});
  for(let i=0;i<activeSlots;i++){assert.equal(s.summary().status,'playing');assert.ok(s.step({type:'select',stack:0}).ok);}
  assert.equal(s.summary().status,'blocked');
 }
});
test('hidden rear voxels do not cause premature defeat at reduced limit',()=>{
 const m={colors:['a','b'],voxels:[[0,0,1,0],[0,0,0,1],[0,0,-1,1]]};
 const s=createSimulator(m,[[{c:1,n:1},{c:1,n:1}],[{c:0,n:1}],[],[]],{activeSlots:2,cameras:[8,-8].map(z=>({position:[0,0,z],target:[0,0,0]}))});
 s.step({type:'select',stack:0});s.step({type:'select',stack:0});assert.equal(s.summary().status,'playing');s.step({type:'rotate',camera:1});assert.ok(s.step({type:'tick'}).launches.length);
});
test('reference uses requested limit and identical certificate sequence',()=>{
 const p=findSpatialWitness(model,stacks,Array(6).fill(0),{cameras});assert.ok(p.ok,p.reason);
 for(const activeSlots of [2,3,4,5]){
  const r=runAgent('reference',model,stacks,{certificate:p.certificate,activeSlots});assert.equal(r.status,'won');assert.equal(r.activeSlots,activeSlots);assert.equal(r.maxOccupied,1);assert.equal(r.collected,6);
 }
});
test('paired sensitivity distinguishes block from policy stop',()=>{
 const base={model:'heart',agent:'random',seed:1,playerActions:2,meanOccupancyFraction:.5,actions:3,collected:2};
 const r=summarizeSensitivity([{...base,activeSlots:5,status:'won'},{...base,activeSlots:2,status:'blocked'},{...base,activeSlots:3,status:'policy-stopped'}]);
 assert.equal(r.paired.find(p=>p.model==='heart'&&p.agent==='random'&&p.activeSlots===2).winToBlock,1);
 assert.equal(r.paired.find(p=>p.model==='heart'&&p.agent==='random'&&p.activeSlots===3).winToBlock,0);
});
