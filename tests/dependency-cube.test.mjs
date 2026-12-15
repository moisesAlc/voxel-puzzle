import test from 'node:test';
import assert from 'node:assert/strict';
import {generateDependencyCube,buildDependencyPuzzle} from '../src/dependency-cube.mjs';
import {analyzeDependencies} from '../src/strategic-dependencies.mjs';
import {verifySpatialWitness} from '../src/spatial-solvability.mjs';
import {buildCubeLab} from '../src/lab-cube.mjs';
test('dependency geometry retains full 7 cubed, eight colors, only two initial exposed colors',()=>{for(const seed of [0,1,2,3,4294967295]){const m=generateDependencyCube(seed);assert.equal(m.voxels.length,343);assert.equal(new Set(m.voxels.map(v=>v.slice(0,3).join(','))).size,343);assert.equal(new Set(m.voxels.map(v=>v[3])).size,8);assert.equal(analyzeDependencies(m).exposed.filter(Boolean).length,2);assert.deepEqual(m,generateDependencyCube(seed));}});
test('three dependency cubes have independently verified four-pile certificates',()=>{for(const seed of [1,2,3]){const q=buildDependencyPuzzle({seed});assert.ok(q.ok,q.reason);assert.equal(q.stacks.length,4);assert.ok(verifySpatialWitness(q.model,q.stacks,q.certificate).ok);assert.ok(q.stacks.flat().every(c=>c.n>=1&&c.n<=20));assert.equal(q.exposure[0].exposedColors,2);}});
test('new Lab generator uses same certified geometry',()=>{const q=buildCubeLab({model:'cube',mechanic:'spatial-stacks',profile:'normal',generator:'dependencies',seed:1});assert.equal(q.model.id,'dependency-cube-v2');assert.ok(verifySpatialWitness(q.model,q.stacks,q.certificate).ok);});

test('heterogeneous piles have at most two consecutive same-color collectors and asymmetric competing tops',()=>{for(const seed of [1,2,3]){const q=buildDependencyPuzzle({seed});assert.ok(q.ok,q.reason);assert.ok(q.metrics.longest<=2);assert.ok(q.metrics.competitors.length);assert.ok(q.metrics.transitions>0);}});
