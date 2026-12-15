import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {sampleTemporal,analyzeTemporal,temporalSummary} from '../src/temporal-analysis.mjs';
const seed=Number(process.argv[2]),{b,p,d,accepted}=JSON.parse(readFileSync('cert-input/seed-'+seed+'.json','utf8'));assert.ok(accepted);
const variants=[['original',b],['matched',p.matched],['risk',p],['scarcity',d],['scarcity-matched',d.matched]],rows=[],trajectories=[];
for(const [variant,q] of variants){
 const unique=new Map(),options={cameras:q.certificate.cameras,minSamples:q.certificate.minSamples,activeSlots:5};
 for(const kind of ['random','greedy','strategic','reference']){
  const r=sampleTemporal(b.model,q.stacks,options,{kind,seed,certificate:q.certificate});
  trajectories.push({seed,variant,kind,status:r.status,missedThresholds:r.missedThresholds,thresholds:r.samples.flatMap(s=>s.thresholds)});
  for(const s of r.samples){const k=JSON.stringify(s.snapshot.actions);if(!unique.has(k))unique.set(k,s.snapshot);}
 }
 for(const snapshot of unique.values())rows.push({variant,snapshot,decision:analyzeTemporal(snapshot,{seed})});
}
const groups=variants.flatMap(([variant])=>['early','middle','late'].map(phase=>({variant,phase,...temporalSummary(rows.filter(r=>r.variant===variant&&r.decision.phase===phase).map(r=>r.decision))})));
mkdirSync('scarcity-results',{recursive:true});writeFileSync('scarcity-results/seed-'+seed+'.json',JSON.stringify({seed,groups,trajectories,rows}));console.log(JSON.stringify({seed,groups,trajectories}));assert.equal(trajectories.length,20);
