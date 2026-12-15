import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCubeLab,cubeLabId,validCubeConfig} from '../src/lab-cube.mjs';
import {verifySpatialWitness} from '../src/spatial-solvability.mjs';
const config={model:'cube',mechanic:'spatial-stacks',profile:'normal',generator:'original',seed:1};
test('Lab cube keys isolate generator and seed',()=>{assert.ok(validCubeConfig(config));assert.notEqual(cubeLabId(config),cubeLabId({...config,generator:'risk'}));assert.notEqual(cubeLabId(config),cubeLabId({...config,seed:2}));assert.equal(validCubeConfig({...config,mechanic:'linear'}),false);});
test('Lab cube original and risk controls provide certified four-stack levels',()=>{for(const generator of ['original','matched','risk']){const q=buildCubeLab({...config,generator});assert.equal(q.model.voxels.length,343);assert.equal(q.model.colors.length,8);assert.equal(q.stacks.length,4);assert.ok(verifySpatialWitness(q.model,q.stacks,q.certificate).ok);}});
