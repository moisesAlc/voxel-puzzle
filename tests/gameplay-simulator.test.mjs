import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSimulator,simulateGame,replayCertificate} from '../src/gameplay-simulator.mjs';
import {validateSpatialLevel} from '../src/spatial-solvability.mjs';
import {generateStrategicPuzzle} from '../src/strategic-cube.mjs';
const model={colors:['red','blue'],voxels:[[0,0,1,0],[0,0,0,1]]};
const stacks=[[{c:1,n:1}],[{c:0,n:1}],[],[]];
const cameras=[8,-8].map(z=>({position:[0,0,z],target:[0,0,0]}));
test('rotation and visibility govern collection; arrival releases slot',()=>{
 const s=createSimulator(model,stacks,{cameras});
 assert.equal(s.step({type:'select',stack:0}).ok,true);
 assert.equal(s.step({type:'tick'}).launches.length,0);
 assert.equal(s.step({type:'rotate',camera:1}).ok,true);
 assert.equal(s.step({type:'tick'}).launches[0].voxel,'0,0,0');
 assert.equal(s.observe().slots[0],null);
 s.step({type:'select',stack:1});s.step({type:'tick'});
 assert.equal(s.summary().status,'won');assert.equal(s.summary().usefulRotations,1);
});
test('invalid actions are rejected without mutation',()=>{
 const s=createSimulator(model,stacks,{cameras}),before=s.observe();
 for(const a of [{type:'select',stack:3},{type:'rotate',camera:0},{type:'rotate',camera:2},{type:'oops'}])assert.equal(s.step(a).ok,false);
 assert.deepEqual(s.observe(),before);assert.equal(s.summary().actions,0);
});
test('observation exposes no hidden geometry or full queue',()=>{
 const m={colors:['a'],voxels:Array.from({length:5},(_,i)=>[i,0,0,0])};
 const s=createSimulator(m,[[...Array.from({length:5},()=>({c:0,n:1}))],[],[],[]],{cameras});
 const o=s.observe();assert.equal(o.stacks[0].length,3);assert.equal(o.grid,undefined);assert.equal(o.certificate,undefined);
 const t=createSimulator(model,stacks,{cameras});assert.deepEqual(t.observe().visible.map(v=>v.c),[0]);
 o.stacks[0][0].n=99;assert.equal(s.observe().stacks[0][0].n,1);
});
test('budget exhaustion and policy stop are not defeats',()=>{
 const a=simulateGame(model,stacks,()=>({type:'tick'}),{cameras,maxActions:3});
 assert.equal(a.status,'budget-exhausted');assert.equal(a.idleTicks,3);
 assert.equal(simulateGame(model,stacks,()=>null,{cameras}).status,'policy-stopped');
 assert.equal(simulateGame(model,stacks,()=>({type:'bad'}),{cameras}).policyError,'Unknown action');
});
test('five occupied collectors with buried active color are blocked',()=>{
 const v=[];for(let x=-2;x<=2;x++)for(let y=-2;y<=2;y++)for(let z=-2;z<=2;z++)v.push([x,y,z,y===0&&Math.abs(x)<=1&&Math.abs(z)<=1&&!(x===0&&z===0)?1:0]);
 const s=createSimulator({colors:['shell','core'],voxels:v},[[{c:1,n:2},{c:1,n:2},{c:1,n:2},{c:1,n:1},{c:1,n:1}],[...Array.from({length:5},()=>({c:0,n:20})),{c:0,n:17}],[],[]],{cameras});
 for(let i=0;i<5;i++)assert.equal(s.step({type:'select',stack:0}).ok,true);
 assert.equal(s.summary().status,'blocked');assert.equal(s.summary().maxOccupied,5);
});
test('simultaneous collectors share the same grid and cannot duplicate',()=>{
 const s=createSimulator(model,stacks,{cameras});
 s.step({type:'select',stack:1});s.step({type:'select',stack:0});
 const r=s.step({type:'tick'});
 assert.deepEqual(r.launches.map(a=>a.voxel),['0,0,1','0,0,0']);
 assert.equal(s.summary().status,'won');assert.equal(s.summary().maxOccupied,2);
});
test('deterministic policy produces identical result and history',()=>{
 const policy=o=>o.legalStacks.length?{type:'select',stack:o.legalStacks.at(-1)}:{type:'tick'};
 const a=simulateGame(model,stacks,policy,{cameras,maxActions:10});
 assert.deepEqual(a,simulateGame(model,stacks,policy,{cameras,maxActions:10}));
 assert.equal(a.status,'won');
});
test('Heart certificate replays 951 voxels through simulator',()=>{
 const m=JSON.parse(readFileSync(new URL('../models/heart.json',import.meta.url),'utf8'));
 const p=validateSpatialLevel(m,{seed:1,aspect:.8,maxChecks:5000});assert.equal(p.ok,true,p.reason);
 const r=replayCertificate(m,p.stacks,p.certificate);assert.equal(r.ok,true,r.reason);assert.equal(r.metrics.collected,951);assert.equal(r.metrics.maxOccupied,1);
 console.log('GP-13.5 heart '+JSON.stringify(r.metrics));
});
test('Strategic cube certificate replays 343 voxels through simulator',()=>{
 const p=generateStrategicPuzzle();assert.equal(p.ok,true,p.reason);
 const r=replayCertificate(p.model,p.stacks,p.certificate);assert.equal(r.ok,true,r.reason);assert.equal(r.metrics.collected,343);assert.equal(r.metrics.maxOccupied,1);
 const bad=structuredClone(p.certificate);bad.actions.pop();assert.equal(replayCertificate(p.model,p.stacks,bad).ok,false);
 console.log('GP-13.5 strategic-cube '+JSON.stringify(r.metrics));
});
