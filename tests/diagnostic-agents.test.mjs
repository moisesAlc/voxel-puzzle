import test from 'node:test';
import assert from 'node:assert/strict';
import {p02Fixture,constructP02Win,verifyP02Win} from '../src/micro-p02.mjs';
import {createSimulator} from '../src/gameplay-simulator.mjs';
import {proveSnapshot,auditRun} from '../src/cognitive-diagnostic.mjs';
test('known P02 fatal first selection is proven, winning alternative not falsely rejected',()=>{const p=p02Fixture(),s=createSimulator(p.model,p.stacks,{activeSlots:4});const a=s.fork(),b=s.fork();a.step({type:'select',stack:1});b.step({type:'select',stack:0});assert.equal(proveSnapshot(a.snapshot()).status,'proven-impossible');assert.notEqual(proveSnapshot(b.snapshot()).status,'proven-impossible');assert.equal(proveSnapshot(a.snapshot(),{maxNodes:1}).status,'unknown');});
test('certified winning prefix never proven impossible',()=>{const p=p02Fixture(),c=constructP02Win(p);assert.ok(verifyP02Win(p,c));const r=auditRun(p,{version:'reference',certificate:c,maxNodes:100});assert.equal(r.metrics.status,'won');assert.equal(r.firstProven,null);assert.equal(r.firstProvenAction,null);});
test('instrumented mental policy records actual alternatives and separates hidden evidence',()=>{const p=p02Fixture(),r=auditRun(p,{version:'mental',h:0,maxNodes:100});assert.ok(r.decisions.length);assert.ok(r.decisions.every(d=>d.trace?.plan?.candidates.length));assert.ok(r.decisions[0].evidence.hiddenCollectors.some(q=>q.length));assert.ok(!Object.hasOwn(r.decisions[0].trace.observation,'columns'));});
