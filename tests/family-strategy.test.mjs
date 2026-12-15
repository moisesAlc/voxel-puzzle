import test from 'node:test';
import assert from 'node:assert/strict';
import {FAMILIES,buildFamily,familyFixture,familyAnalysis} from '../src/strategic-families.mjs';
import {verifyP02Win} from '../src/micro-p02.mjs';
for(const kind of Object.keys(FAMILIES))test(kind+' geometry balance and replay at 4–6 slots',()=>{const p=familyFixture(kind);assert.equal(p.model.voxels.length,FAMILIES[kind].count);for(let c=0;c<4;c++)assert.equal(p.model.voxels.filter(v=>v[3]===c).length,p.stacks.flat().filter(q=>q.c===c).reduce((n,q)=>n+q.n,0));for(const activeSlots of [4,5,6]){const r=buildFamily(kind,{activeSlots});assert.ok(r.ok,r.reason);assert.ok(verifyP02Win(r,r.certificate));}assert.ok(familyAnalysis(buildFamily(kind)).some(c=>c.status==='recoverable'));});
