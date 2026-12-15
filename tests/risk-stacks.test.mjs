import test from 'node:test';
import assert from 'node:assert/strict';
import {generateStrategicPuzzle} from '../src/strategic-cube.mjs';
import {generateRiskStacks} from '../src/risk-stacks.mjs';
import {verifySpatialWitness,findSpatialWitness} from '../src/spatial-solvability.mjs';
import {createSimulator,replayCertificate} from '../src/gameplay-simulator.mjs';
const baseline=generateStrategicPuzzle();
const p=generateRiskStacks(baseline.model,baseline);
test('canonical risk generator certified and deterministic',()=>{
 assert.ok(baseline.ok,baseline.reason);assert.ok(p.ok,p.reason);
 assert.deepEqual(p,generateRiskStacks(baseline.model,baseline));
 assert.equal(p.stacks.length,4);
 assert.ok(verifySpatialWitness(baseline.model,p.stacks,p.certificate).ok);
 assert.ok(verifySpatialWitness(baseline.model,p.matched.stacks,p.matched.certificate).ok);
});
test('risk prefixes are legal and genuinely block at all limits',()=>{
 assert.ok(p.ok,p.reason);
 for(const c of p.consequences){
  const s=createSimulator(baseline.model,p.stacks,{cameras:p.certificate.cameras,minSamples:p.certificate.minSamples,activeSlots:c.activeSlots});
  for(const a of c.losingActions)assert.ok(s.step(a).ok);
  assert.equal(s.summary().status,'blocked');assert.equal(s.summary().collected,0);
  assert.equal(replayCertificate(baseline.model,p.stacks,p.certificate,{activeSlots:c.activeSlots}).metrics.collected,343);
  assert.notEqual(c.winningFirstStack,c.losingActions[0].stack);
 }
});
test('three risk tops are buried and cross-pile events observed',()=>{
 assert.ok(p.ok,p.reason);
 for(const i of p.riskPiles)assert.ok(p.hiddenColors.includes(p.stacks[i][0].c));
 assert.ok(!p.hiddenColors.includes(p.stacks[p.safePile][0].c));
 assert.ok(p.crossPile[p.safePile].some(Boolean));
});
test('matched control has exactly the same collector multiset',()=>{
 assert.ok(p.ok,p.reason);
 const batches=s=>s.flat().map(q=>q.c+':'+q.n).sort();
 assert.deepEqual(batches(p.stacks),batches(p.matched.stacks));
 const counts=s=>s.flat().reduce((a,q)=>(a[q.c]=(a[q.c]||0)+q.n,a),{});
 assert.deepEqual(counts(p.stacks),counts(baseline.stacks));
});
test('invalid baseline rejected and no hidden colors handled explicitly',()=>{
 assert.equal(generateRiskStacks(baseline.model,{}).ok,false);
 const m={colors:['a'],voxels:[[0,0,0,0]]},stacks=[[{c:0,n:1}],[],[],[]];
 const b={...findSpatialWitness(m,stacks,[0]),stacks};
 assert.equal(generateRiskStacks(m,b).reason,'No initially buried color');
});
