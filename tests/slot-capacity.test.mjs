import test from 'node:test';
import assert from 'node:assert/strict';
import {selectTop,DEFAULT_ACTIVE_SLOTS,MAX_ACTIVE_SLOTS} from '../src/four-stacks.mjs';
import {createSimulator} from '../src/gameplay-simulator.mjs';
import {spatialCollectionStep,acknowledgeArrival} from '../src/spatial-collection.mjs';
import {createVoxelGrid,createView} from '../src/voxel-visibility.mjs';
test('Lab slot range defaults to four and caps at six',()=>{assert.equal(DEFAULT_ACTIVE_SLOTS,4);assert.equal(MAX_ACTIVE_SLOTS,6);for(const n of [4,5,6]){let stacks=[[{c:0,n:1}],[],[],[]],slots=Array(n).fill(null);const r=selectTop(stacks,slots,0);assert.ok(r.ok);assert.equal(r.slots.length,n);}assert.throws(()=>selectTop([[],[],[],[]],Array(7).fill(null),0));});
test('spatial collection and arrival accept four to six slots',()=>{for(const n of [4,5,6]){const slots=Array(n).fill(null);slots[n-1]={c:0,n:1,pending:0};const r=spatialCollectionStep(createVoxelGrid([[0,0,0,0]]),slots,createView({position:[0,0,8],target:[0,0,0]}));assert.equal(r.launches[0].slot,n-1);assert.equal(acknowledgeArrival(r.slots,n-1)[n-1],null);}});
test('simulator supports six active slots and rejects seventh',()=>{const model={colors:['red'],voxels:Array.from({length:7},(_,i)=>[i,0,0,0])},stacks=[Array.from({length:7},()=>({c:0,n:1})),[],[],[]];for(const n of [4,5,6]){const s=createSimulator(model,stacks,{activeSlots:n});for(let i=0;i<n;i++)assert.ok(s.step({type:'select',stack:0}).ok);assert.equal(s.observe().slots.length,n);assert.equal(s.step({type:'select',stack:0}).ok,false);assert.deepEqual(s.fork().observe(),s.observe());}assert.throws(()=>createSimulator(model,stacks,{activeSlots:7}));});
