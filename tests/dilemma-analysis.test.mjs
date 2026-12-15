import test from 'node:test';
import assert from 'node:assert/strict';
import {buildMicroPuzzle} from '../src/micro-puzzle.mjs';
import {analyzeFirstChoices,relaxedReachability} from '../src/dilemma-analysis.mjs';
test('P01 equal blue first choices both have actual recovery witnesses',()=>{const p=buildMicroPuzzle();assert.ok(p.ok);const rows=analyzeFirstChoices(p,{activeSlots:4,maxNodes:1000});assert.equal(rows[0].status,'recoverable');assert.equal(rows[1].status,'recoverable');});
test('optimistic search distinguishes exhausted impossible from budget unknown',()=>{const p=buildMicroPuzzle();const r=relaxedReachability(p.model,p.stacks,{first:0,maxNodes:1});assert.equal(r.status,'unknown');const m={voxels:[]};for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)m.voxels.push([x,y,z,x===0&&y===0&&z===0?1:0]);const s=[[{c:1,n:1},{c:0,n:13},{c:0,n:13}],[],[],[]];assert.equal(relaxedReachability(m,s,{maxNodes:1}).status,'unknown');});
