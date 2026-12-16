import test from 'node:test';
import assert from 'node:assert/strict';
import {COUNTERPROOFS,counterproofFixture,buildCounterproof} from '../src/counterproof-families.mjs';
import {verifyP02Win} from '../src/micro-p02.mjs';
import {validCubeConfig,buildCubeLab,cubeLabId} from '../src/lab-cube.mjs';
for(const kind of Object.keys(COUNTERPROOFS))test(kind+' balanced, certified, playable with 4/5/6 slots',()=>{
 const p=counterproofFixture(kind),v=new Map(),q=new Map();
 for(const x of p.model.voxels)v.set(x[3],(v.get(x[3])||0)+1);
 for(const x of p.stacks.flat())q.set(x.c,(q.get(x.c)||0)+x.n);
 assert.deepEqual([...v].sort(),[...q].sort());assert.equal(p.model.voxels.length,COUNTERPROOFS[kind].count);
 assert.equal(new Set(p.model.voxels.map(x=>x.slice(0,3).join(','))).size,p.model.voxels.length);
 for(const activeSlots of [4,5,6]){const b=buildCounterproof(kind,{activeSlots});assert.ok(b.ok,kind);assert.ok(verifyP02Win(b,b.certificate));assert.equal(b.strategicStatus,'experimental');}
 const c={model:'cube',mechanic:'spatial-stacks',profile:'normal',generator:kind,seed:4294967295,activeSlots:4};
 assert.ok(validCubeConfig(c));assert.ok(buildCubeLab(c).certificate);assert.notEqual(cubeLabId(c),cubeLabId({...c,generator:'p02'}));
});
