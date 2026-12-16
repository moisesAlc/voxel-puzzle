import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validCubeConfig,buildCubeLab} from '../src/lab-cube.mjs';
test('all published Lab options accept reported unsigned seed and four slots',()=>{for(const generator of ['p02','f02','f03','f04','f05','f06']){const c={model:'cube',generator,mechanic:'spatial-stacks',profile:'normal',seed:3761778580,activeSlots:4};assert.ok(validCubeConfig(c),generator);assert.ok(buildCubeLab(c).model.voxels.length);}});
test('Lab entry and worker imports use same release version',()=>{for(const [path,needle] of [['index.html','game.js?v=gp13-solver1'],['game.js','lab-cube.mjs?v=gp13-solver1'],['game.js','lab-cube-worker.mjs?v=gp13-solver1'],['src/lab-cube-worker.mjs','lab-cube.mjs?v=gp13-solver1'],['src/lab-cube.mjs','strategic-families.mjs?v=gp13-families1']])assert.ok(readFileSync(new URL('../'+path,import.meta.url),'utf8').includes(needle),path);});
test('retired CP exercises absent from selector and navigation',()=>{const html=readFileSync(new URL('../index.html',import.meta.url),'utf8'),nav=readFileSync(new URL('../src/lab-navigation.mjs',import.meta.url),'utf8');for(let i=1;i<=8;i++){assert.ok(!html.includes('value="cp0'+i+'"'));assert.ok(!nav.includes("'cp0"+i+"'"));}});
