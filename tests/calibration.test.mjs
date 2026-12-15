import test from 'node:test';
import assert from 'node:assert/strict';
import {control,oracle,evaluateControl,permutations,auditPermutation} from '../src/cognitive-calibration.mjs';
import {planPreview} from '../src/cognitive-agents.mjs';
for(let d=0;d<=5;d++)test('control depth '+d,()=>{const g=control(d);assert.equal(oracle(g).win,true);assert.equal(oracle(g,'trap0').win,false);assert.equal(oracle(g).distance,d+1);for(let h=0;h<=5;h++){const a=evaluateControl(g,h);assert.equal(a.win,h>=d);assert.equal(a.choice,evaluateControl(g,h,{reverse:true}).choice);}});

test('all 24 permutations unique',()=>assert.equal(new Set(permutations([0,1,2,3]).map(JSON.stringify)).size,24));
test('actual preview planner permutation audit detects index ties',()=>{const o={activeSlots:4,slots:[null,null,null,null],stacks:[[{c:0,n:1}],[{c:1,n:1}],[],[]],legalStacks:[0,1],visible:[{id:'0',c:0},{id:'1',c:1}]};assert.equal(auditPermutation(o,planPreview,0).distinct.length,2);});
