import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {generateStrategicPuzzle} from '../src/strategic-cube.mjs';
import {generateRiskStacks} from '../src/risk-stacks.mjs';
import {generateDistributedStacks,verifyDistributedTrap} from '../src/distributed-stacks.mjs';
import {sampleTemporal,analyzeTemporal,temporalSummary} from '../src/temporal-analysis.mjs';
const seed=Number(process.argv[2]);assert.ok([1,2,3].includes(seed));
const start=performance.now(),b=generateStrategicPuzzle({modelSeed:seed,collectorSeed:seed});assert.ok(b.ok,b.reason);
const p=generateRiskStacks(b.model,b,{seed});assert.ok(p.ok,p.reason);
const d=generateDistributedStacks(b.model,p,{seed}),rows=[],trajectories=[];
const variants=[['original',b],['matched',p.matched],['risk',p],...(d.certificate?[['distributed',d]]:[])];
for(const [variant,q] of variants){
 const unique=new Map(),options={cameras:q.certificate.cameras,minSamples:q.certificate.minSamples,activeSlots:5};
 for(const kind of ['random','greedy','strategic','reference']){
  const r=sampleTemporal(b.model,q.stacks,options,{kind,seed,certificate:q.certificate});
  trajectories.push({seed,variant,kind,status:r.status,missedThresholds:r.missedThresholds,thresholds:r.samples.flatMap(s=>s.thresholds)});
  for(const s of r.samples){const k=JSON.stringify(s.snapshot.actions);if(!unique.has(k))unique.set(k,{snapshot:s.snapshot,members:[]});unique.get(k).members.push({kind,sources:s.sources,thresholds:s.thresholds});}
 }
 for(const {snapshot,members} of unique.values()){
  const decision=analyzeTemporal(snapshot,{seed});rows.push({variant,members,decision});console.log(JSON.stringify({seed,variant,fraction:decision.fraction,...temporalSummary([decision])}));
 }
}
const groups=variants.flatMap(([variant])=>['early','middle','late'].map(phase=>({variant,phase,...temporalSummary(rows.filter(r=>r.variant===variant&&r.decision.phase===phase).map(r=>r.decision))})));
const verified=(d.traps??[]).every(t=>verifyDistributedTrap(b.model,d,t));
const result={seed,accepted:d.ok,reason:d.reason,attempts:d.attempts,phases:d.phases??[],contrasts:d.contrasts??[],verified,distributed:d,groups,trajectories,rows,elapsedMs:performance.now()-start};
mkdirSync('distributed-results',{recursive:true});writeFileSync('distributed-results/seed-'+seed+'.json',JSON.stringify(result,null,2));
console.log(JSON.stringify({seed,accepted:d.ok,reason:d.reason,phases:result.phases,contrasts:result.contrasts,verified,groups,trajectories,elapsedMs:result.elapsedMs}));
assert.ok(verified,'Invalid certificate');
// Aggregator gates acceptance after preserving all individual results.
