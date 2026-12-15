import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validCubeConfig,buildCubeLab} from '../src/lab-cube.mjs';
test('all published Lab options accept reported unsigned seed and four slots',()=>{for(const generator of ['capacity','preview','reserve','cross','p02']){const c={model:'cube',generator,mechanic:'spatial-stacks',profile:'normal',seed:3761778580,activeSlots:4};assert.ok(validCubeConfig(c),generator);assert.ok(buildCubeLab(c).model.voxels.length);}});
test('Lab entry and worker imports use same release version',()=>{for(const [path,needle] of [['index.html','game.js?v=gp13-progression2'],['game.js','lab-cube.mjs?v=gp13-progression2'],['game.js','lab-cube-worker.mjs?v=gp13-progression2'],['src/lab-cube-worker.mjs','lab-cube.mjs?v=gp13-progression2'],['src/lab-cube.mjs','strategic-progression.mjs?v=gp13-progression2']])assert.ok(readFileSync(new URL('../'+path,import.meta.url),'utf8').includes(needle),path);});