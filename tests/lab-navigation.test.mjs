import test from 'node:test';
import assert from 'node:assert/strict';
import {nextLabConfig,LAB_CHALLENGE_ORDER} from '../src/lab-navigation.mjs';
import {readFileSync} from 'node:fs';
test('Lab progression advances F01 to F06 preserving seed, slots and original configuration',()=>{for(const activeSlots of [4,5,6]){const c={model:'cube',generator:'p02',seed:3761778580,activeSlots,profile:'normal',mechanic:'spatial-stacks'};let next=c;for(const generator of LAB_CHALLENGE_ORDER.slice(1)){next=nextLabConfig(next);assert.deepEqual(next,{...c,generator});}assert.equal(nextLabConfig(next),null);assert.equal(c.generator,'p02');}});
test('heart and retired experiments have no automatic next challenge',()=>{assert.equal(nextLabConfig({model:'heart'}),null);assert.equal(nextLabConfig({model:'cube',generator:'capacity'}),null);assert.equal(nextLabConfig(null),null);});
test('victory navigation preserves campaign exit and uses save-aware Lab load',()=>{const game=readFileSync(new URL('../game.js',import.meta.url),'utf8');assert.ok(game.includes('victoryLabNext.onclick=goNextLab'));assert.ok(game.includes('await loadLab(config,true)'));assert.ok(game.includes("victoryLabNext.hidden=!labMode"));assert.ok(game.includes("victoryNext.textContent=labMode?'Voltar à campanha'"));});
