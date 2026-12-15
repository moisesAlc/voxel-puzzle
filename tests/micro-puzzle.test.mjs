import test from 'node:test';
import assert from 'node:assert/strict';
import {buildMicroPuzzle} from '../src/micro-puzzle.mjs';
import {createSimulator,replayCertificate} from '../src/gameplay-simulator.mjs';
test('micro puzzle wins at each supported slot count',()=>{const q=buildMicroPuzzle();assert.ok(q.ok,q.reason);for(const activeSlots of [4,5,6])assert.ok(replayCertificate(q.model,q.stacks,q.certificate,{activeSlots}).ok);});
test('micro puzzle has equivalent first capacities and different successors; premature core demands block at four',()=>{const q=buildMicroPuzzle();assert.deepEqual(q.stacks[0][0],q.stacks[1][0]);assert.notEqual(q.stacks[0][1].c,q.stacks[1][1].c);const s=createSimulator(q.model,q.stacks,{activeSlots:4,cameras:q.certificate.cameras});for(const stack of [1])assert.ok(s.step({type:'select',stack}).ok);assert.ok(s.step({type:'tick'}).launches.length);for(const stack of [1,1,2,2])assert.ok(s.step({type:'select',stack}).ok);assert.equal(s.summary().status,'blocked');});
