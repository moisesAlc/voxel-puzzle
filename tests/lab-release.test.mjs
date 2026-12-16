import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validCubeConfig,buildCubeLab} from '../src/lab-cube.mjs';
test('all published Lab options accept reported unsigned seed and four slots',()=>{for(const generator of ['p02','f02','f03','f04','f05','f06']){const c={model:'cube',generator,mechanic:'spatial-stacks',profile:'normal',seed:3761778580,activeSlots:4};assert.ok(validCubeConfig(c),generator);assert.ok(buildCubeLab(c).model.voxels.length);}});
test('Lab worker inherits the page cache key',()=>{const game=readFileSync(new URL('../game.js',import.meta.url),'utf8'),worker=readFileSync(new URL('../src/lab-cube-worker.mjs',import.meta.url),'utf8');assert.ok(game.includes("new URL('./src/lab-cube-worker.mjs'+new URL(import.meta.url).search"));assert.ok(worker.includes("import('./lab-cube.mjs'+new URL(import.meta.url).search)"));});
test('retired CP exercises absent from selector and navigation',()=>{const html=readFileSync(new URL('../index.html',import.meta.url),'utf8'),nav=readFileSync(new URL('../src/lab-navigation.mjs',import.meta.url),'utf8');for(let i=1;i<=8;i++){assert.ok(!html.includes('value="cp0'+i+'"'));assert.ok(!nav.includes("'cp0"+i+"'"));}});
