import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validCubeConfig,buildCubeLab} from '../src/lab-cube.mjs';
test('all published Lab options accept reported unsigned seed and four slots',()=>{for(const generator of ['p02','f02','f03','f04','f05','f06','cp01','cp02','cp03','cp04','cp05','cp06','cp07','cp08']){const c={model:'cube',generator,mechanic:'spatial-stacks',profile:'normal',seed:3761778580,activeSlots:4};assert.ok(validCubeConfig(c),generator);assert.ok(buildCubeLab(c).model.voxels.length);}});
test('Lab entry and worker imports use same release version',()=>{for(const [path,needle] of [['index.html','game.js?v=gp13-cp1'],['game.js','lab-cube.mjs?v=gp13-cp1'],['game.js','lab-cube-worker.mjs?v=gp13-cp1'],['src/lab-cube-worker.mjs','lab-cube.mjs?v=gp13-cp1'],['src/lab-cube.mjs','strategic-families.mjs?v=gp13-families1']])assert.ok(readFileSync(new URL('../'+path,import.meta.url),'utf8').includes(needle),path);});