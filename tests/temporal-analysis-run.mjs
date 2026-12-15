import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {generateStrategicPuzzle} from '../src/strategic-cube.mjs';
import {generateRiskStacks} from '../src/risk-stacks.mjs';
import {sampleTemporal,analyzeTemporal,temporalSummary} from '../src/temporal-analysis.mjs';
const rows=[],trajectories=[],known=[],seeds=[1,2,3],variants=['original','matched','risk'],agents=['random','greedy','strategic','reference'];
const start=performance.now();
for(const seed of seeds){
 const b=generateStrategicPuzzle({modelSeed:seed,collectorSeed:seed});assert.ok(b.ok,b.reason);
 const p=generateRiskStacks(b.model,b,{seed});assert.ok(p.ok,p.reason);
 for(const [variant,q] of [['original',b],['matched',p.matched],['risk',p]]){
  const options={cameras:q.certificate.cameras,minSamples:q.certificate.minSamples,activeSlots:5};
  // Identical action prefixes across agents share analysis; source membership
  // retained separately. No cross-configuration or cross-prefix dedup.
  const unique=new Map();
  for(const kind of agents){
   const r=sampleTemporal(b.model,q.stacks,options,{kind,seed,certificate:q.certificate});
   trajectories.push({seed,variant,kind,status:r.status,missedThresholds:r.missedThresholds,samples:r.samples.length,thresholds:r.samples.flatMap(s=>s.thresholds)});
   for(const s of r.samples){
    const key=JSON.stringify(s.snapshot.actions);
    if(!unique.has(key))unique.set(key,{snapshot:s.snapshot,members:[]});
    unique.get(key).members.push({kind,sources:s.sources,thresholds:s.thresholds});
   }
  }
  for(const {snapshot,members} of unique.values()){
   const decision=analyzeTemporal(snapshot,{seed});
   rows.push({seed,variant,snapshot,members,decision});
   console.log('GP-13.8.4.3 '+JSON.stringify({seed,variant,members,fraction:decision.fraction,...temporalSummary([decision])}));
  }
  if(variant==='risk'){
   const root=rows.find(r=>r.seed===seed&&r.variant===variant&&r.snapshot.actions.length===0);
   assert.ok(root&&root.decision.branches.some(b=>b.selectionFound),'Known five-slot risk missed');
   known.push({seed,found:true});
  }
 }
}
const phases=['early','middle','late'],groups=variants.flatMap(variant=>phases.flatMap(phase=>['all','threshold','pressure','pre-block'].map(source=>{
 const rs=rows.filter(r=>r.variant===variant&&r.decision.phase===phase&&(source==='all'||r.members.some(m=>m.sources.includes(source))));
 return {variant,phase,source,...temporalSummary(rs.map(r=>r.decision))};
})));
const pct=x=>x==null?'—':(100*x).toFixed(1)+'%';
const md=['# GP-13.8.4.3-hotfix.1 — Temporal decisions','','Trajectories: '+trajectories.length+' | Unique prefixes: '+rows.length+' | Known five-slot roots: '+known.length+'/3 | Elapsed ms: '+(performance.now()-start).toFixed(0),'','| Variant | Phase | Source | States | Branches | Critical | Tactical | Strategic candidates | Legacy strategic | Strategic contrasts | Risky | Recoverable | Recovery | Forced blocks | Inconclusive | Mixed-only |','|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|',...groups.map(g=>'| '+[g.variant,g.phase,g.source,g.states,g.branches,g.critical,g.tactical,g.strategicCandidates,g.legacyStrategicCandidates,g.strategicContrasts,g.risky,g.recoverable,pct(g.recoveryLowerBound),g.immediateBlocks,g.inconclusive,g.mixedOnly].join(' | ')+' |'),'','## Coverage',...trajectories.map(t=>JSON.stringify(t)),'','Unique prefix counts; source strata may overlap. Recovery conditional on observed risky branches; no evidence is not safety. Mixed search bounded to 24 nodes, depth 8, two sampled rotations per node; selection search 24 nodes, depth 5; greedy/strategic continuations 1000 actions. Strategic candidates require independently replayed productive collection before a subsequent selection in a blocked continuation. Legacy counts use the old tick-presence proxy for comparison. Strategic contrasts additionally require a distinct locally fillable winning alternative with no observed block witness, not proof of safety or planning necessity.'].join('\n');
mkdirSync('temporal-results',{recursive:true});writeFileSync('temporal-results/results.json',JSON.stringify({rows,trajectories,known,groups},null,2));writeFileSync('temporal-results/report.md',md);console.log(md);
assert.equal(trajectories.length,36);assert.equal(known.length,3);
