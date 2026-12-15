import test from 'node:test';
import assert from 'node:assert/strict';
import {makeSnapshot} from '../src/critical-decisions.mjs';
import {searchRiskBlocks,verifyBlockWitness,compareBlockSearch,selectionStateKey,riskOrder} from '../src/risk-search.mjs';
const model={colors:['shell','core'],voxels:[]};
for(let x=-2;x<=2;x++)for(let y=-2;y<=2;y++)for(let z=-2;z<=2;z++)model.voxels.push([x,y,z,y===0&&Math.abs(x)<=1&&Math.abs(z)<=1?1:0]);
const stacks=[[{c:1,n:2},{c:1,n:2}],[{c:1,n:2},{c:1,n:2}],[{c:1,n:1}],[...Array.from({length:5},()=>({c:0,n:20})),{c:0,n:16}]];
const cameras=[{position:[0,0,20],target:[0,0,0]}];
const snap=(activeSlots=5)=>makeSnapshot(model,stacks,{activeSlots,cameras});
test('risk DFS detects known five-slot block under fixed 24 nodes',()=>{
 const s=snap(),r=searchRiskBlocks(s,{initialNodes:24,maxNodes:24});assert.ok(r.found);assert.equal(r.path.length,5);assert.ok(verifyBlockWitness(s,r.path));assert.ok(r.nodes<=24);
});
test('adaptive budget grows but never exceeds cap',()=>{
 const s=snap(),r=searchRiskBlocks(s,{initialNodes:1,maxNodes:8});assert.ok(r.found);assert.ok(r.extensions>0);assert.ok(r.nodes<=8);assert.ok(r.budget<=8);
});
test('budget/depth exhaustion is not a block',()=>{
 const s=snap();for(const opts of [{maxDepth:4},{initialNodes:1,maxNodes:1},{maxDepth:0}]){
 const r=searchRiskBlocks(s,opts);assert.equal(r.found,false);assert.equal(r.path,null);}
});
test('safe exposed-only fixture never falsely reports a block',()=>{
 const s=makeSnapshot({colors:['a'],voxels:[[0,0,0,0],[1,0,0,0]]},[[{c:0,n:1}],[{c:0,n:1}],[],[]],{activeSlots:2,cameras});
 const r=compareBlockSearch(s);assert.ok([r.bfs,r.fixed,r.adaptive].every(x=>!x.found));assert.equal(verifyBlockWitness(s,[{type:'select',stack:0}]),false);
});
test('dedup key distinguishes ordered slots and full pile offsets',()=>{
 const o={camera:0,remaining:10,slots:[{c:1,n:1},{c:0,n:2}],status:'playing'};
 assert.notEqual(selectionStateKey(o,[1,0,0,0]),selectionStateKey(o,[0,1,0,0]));
 assert.notEqual(selectionStateKey(o,[1,1,0,0]),selectionStateKey({...o,slots:[...o.slots].reverse()},[1,1,0,0]));
});
test('dedup actually eliminates equivalent selection paths',()=>{
 const s=makeSnapshot({colors:['a'],voxels:Array.from({length:6},(_,i)=>[i,0,0,0])},[[{c:0,n:1},{c:0,n:1}],[{c:0,n:1},{c:0,n:1}],[{c:0,n:1}],[{c:0,n:1}]],{activeSlots:5,cameras});
 const r=searchRiskBlocks(s,{maxDepth:3,initialNodes:256,maxNodes:256});assert.ok(r.duplicates>0);assert.equal(r.found,false);
});
test('risk ordering deterministic and uses only observation',()=>{
 const o={visible:[{c:0}],slots:[],legalStacks:[0,1],stacks:[[{c:0,n:1}],[{c:1,n:1}]]};assert.deepEqual(riskOrder(o),[1,0]);
});
test('rotation-only obstruction is not a terminal block',()=>{
 const m={colors:['a','b'],voxels:[[0,0,1,0],[0,0,0,1],[0,0,-1,1]]};
 const s=makeSnapshot(m,[[{c:1,n:1},{c:1,n:1}],[{c:0,n:1}],[],[]],{activeSlots:2,cameras:[8,-8].map(z=>({position:[0,0,z],target:[0,0,0]}))});
 assert.equal(searchRiskBlocks(s).found,false);
});
test('deterministic witness and work counters excluding elapsed time',()=>{
 const {elapsedMs:a,...x}=searchRiskBlocks(snap());const {elapsedMs:b,...y}=searchRiskBlocks(snap());assert.deepEqual(x,y);
});
