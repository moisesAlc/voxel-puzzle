import test from 'node:test';
import assert from 'node:assert/strict';
import {wilson95,summarizeTrials,markdownReport,benchmarkModels} from '../src/strategic-benchmark.mjs';
test('Wilson boundary cases and empty sample',()=>{assert.equal(wilson95(0,0),null);const a=wilson95(0,5),b=wilson95(5,5);assert.ok(a[0]<1e-12&&a[1]>.43&&a[1]<.44);assert.ok(b[0]>.56&&b[0]<.57&&b[1]>.999);assert.throws(()=>wilson95(6,5));});
test('Wilson known interval for 5 of 10',()=>{const [a,b]=wilson95(5,10);assert.ok(Math.abs(a-.236593)<.00001);assert.ok(Math.abs(b-.763407)<.00001);});
test('outcomes separated and win-only efficiency',()=>{const a=summarizeTrials([{status:'won',actions:10,collected:20,rotations:2,meanOccupied:2},{status:'blocked',actions:5,collected:3},{status:'budget-exhausted',actions:30,collected:2},{status:'policy-stopped',actions:8,collected:1}]);assert.equal(a.winRate,.25);assert.equal(a.blockRate,.25);assert.equal(a.budgetExhausted,1);assert.equal(a.policyStopped,1);assert.equal(a.wonOnly.actions,10);assert.equal(a.wonVoxelsPerAction,2);assert.equal(a.all.actions,13.25);});
test('empty group has no fabricated rate',()=>{const a=summarizeTrials([]);assert.equal(a.winRate,null);assert.equal(a.winCI95,null);assert.equal(a.wonOnly.actions,null);});
test('report retains rejected configurations and uncertainty',()=>{const s=markdownReport({profile:'normal',seeds:[1],maxActions:10,configs:[],rejected:[{model:'heart',seed:1,reason:'unproven'}],rows:[],groups:[{model:'heart',agent:'random',...summarizeTrials([])}],paired:[]});assert.match(s,/unproven/);assert.match(s,/not an IID sample/);});
test('invalid seed panels rejected before simulation',()=>{assert.throws(()=>benchmarkModels(null,{seeds:[1,1]}));assert.throws(()=>benchmarkModels(null,{seeds:[]}));});
