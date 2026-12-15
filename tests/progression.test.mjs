import test from 'node:test';
import assert from 'node:assert/strict';
import {PROGRESSION,buildProgression,assessProgression} from '../src/strategic-progression.mjs';
import {verifyP02Win} from '../src/micro-p02.mjs';
import {buildCubeLab} from '../src/lab-cube.mjs';
for(const kind of Object.keys(PROGRESSION))test('progression '+kind+' balanced and replayable at 4–6 slots',()=>{for(const activeSlots of [4,5,6]){const p=buildProgression(kind,{activeSlots});assert.ok(p.ok,p.reason);assert.equal(p.model.voxels.length,PROGRESSION[kind].count);assert.equal(p.stacks.length,4);assert.ok(verifyP02Win(p,p.certificate));for(let c=0;c<3;c++)assert.equal(p.model.voxels.filter(v=>v[3]===c).length,p.stacks.flat().filter(q=>q.c===c).reduce((n,q)=>n+q.n,0));}const p=buildProgression(kind);assert.ok(assessProgression(p).visibleGate);const lab=buildCubeLab({model:'cube',mechanic:'spatial-stacks',profile:'normal',generator:kind,seed:1,activeSlots:4});assert.equal(lab.model.id,p.model.id);});
