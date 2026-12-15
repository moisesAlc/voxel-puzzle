import test from 'node:test';
import assert from 'node:assert/strict';
import {COGNITIVE,cognitiveAgent,planPreview,previewState,previewSelect} from '../src/cognitive-agents.mjs';
const obs={status:'playing',remaining:5,camera:0,cameraCount:1,activeSlots:4,slots:[null,null,null,null],states:['empty','empty','empty','empty'],stacks:[[{c:0,n:1},{c:1,n:2}],[{c:0,n:2}],[],[]],visible:[{id:'0,0,0',c:0},{id:'1,0,0',c:1}],legalStacks:[0,1]};
test('all cognitive policies emit legal actions using only observation',()=>{for(const k of COGNITIVE){const a=cognitiveAgent(k)(structuredClone(obs));assert.equal(a.type,'select');assert.ok(obs.legalStacks.includes(a.stack));}});
test('preview consumes observed supply, never invents hidden collectors',()=>{const s=previewState(obs),a=previewSelect(s,0),b=previewSelect(a,1);assert.equal(a.supply.get(0),0);assert.equal(b.slots[0].n,2);assert.equal(b.stacks[1].length,0);assert.equal(obs.stacks[0].length,2);});
test('horizons bounded and deterministic, no mutation',()=>{for(let h=0;h<=5;h++){const before=JSON.stringify(obs),a=planPreview(obs,{horizon:h,maxNodes:8});assert.ok(a.nodes<=8);assert.deepEqual(a,planPreview(obs,{horizon:h,maxNodes:8}));assert.equal(JSON.stringify(obs),before);}});
test('same observations imply same decisions despite hidden metadata',()=>{for(const k of COGNITIVE)assert.deepEqual(cognitiveAgent(k)({...obs,hidden:{secret:1}}),cognitiveAgent(k)({...obs,hidden:{secret:2}}));});
