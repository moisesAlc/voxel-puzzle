import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {generateStrategicPuzzle} from '../src/strategic-cube.mjs';
import {generateRiskStacks} from '../src/risk-stacks.mjs';
import {makeSnapshot,restoreSnapshot} from '../src/critical-decisions.mjs';
import {searchRiskBlocks} from '../src/risk-search.mjs';
import {searchForkBlocks,sampleTrajectory} from '../src/fork-analysis.mjs';
const rows=[],trajectories=[],known=[];
function compare(snapshot,meta){
 const a=searchRiskBlocks(snapshot,{initialNodes:24,maxNodes:24,adaptive:false}),b=searchForkBlocks(snapshot);
 for(const k of ['found','path','metrics','nodes','duplicates','expansions','maxReachedDepth','reason'])assert.deepEqual(b[k],a[k],k);
 rows.push({...meta,fraction:snapshot.summary.collectionFraction,prefix:snapshot.actions.length,replay:a,fork:b});
 return b;
}
for(const seed of [1,2,3]){
 const b=generateStrategicPuzzle({modelSeed:seed,collectorSeed:seed});assert.ok(b.ok,b.reason);
 const p=generateRiskStacks(b.model,b,{seed});assert.ok(p.ok,p.reason);
 for(const activeSlots of [2,3,5]){
  const s=makeSnapshot(b.model,p.stacks,{cameras:p.certificate.cameras,minSamples:p.certificate.minSamples,activeSlots,maxActions:3000});
  const r=compare(s,{seed,variant:'risk',activeSlots,kind:'known',source:'root'});assert.ok(r.found);known.push({seed,activeSlots,found:r.found});
 }
 // Three variants, four trajectories, five slots. Use actual reached phases.
 for(const [variant,q] of [['original',b],['matched',p.matched],['risk',p]])for(const kind of ['random','greedy','strategic','reference']){
  const r=sampleTrajectory(b.model,q.stacks,{cameras:q.certificate.cameras,minSamples:q.certificate.minSamples,activeSlots:5},{kind,seed,certificate:q.certificate});
  trajectories.push({seed,variant,kind,status:r.status,metrics:r.metrics,missedThresholds:r.missedThresholds,samples:r.samples.length});
  for(const sample of r.samples)compare(sample.snapshot,{seed,variant,activeSlots:5,kind,source:sample.source});
 }
}
const phase=r=>r.fraction<1/3?'early':r.fraction<2/3?'middle':'late';
const groups=['early','middle','late'].map(name=>{
 const rs=rows.filter(r=>phase(r)===name),sum=(m,k)=>rs.reduce((n,r)=>n+r[m][k],0),old=sum('replay','elapsedMs'),now=sum('fork','elapsedMs');
 return {phase:name,n:rs.length,found:rs.filter(r=>r.fork.found).length,nodes:sum('fork','nodes'),oldMs:old,newMs:now,speedup:now?old/now:null,oldReplay:sum('replay','replaySteps'),newReplay:sum('fork','replaySteps'),hits:sum('fork','observationHits'),misses:sum('fork','observationMisses')};
});
const md=['# GP-13.8.4.2 — Fork equivalence and performance','','Known blocks: '+known.length+'/9 | Compared states: '+rows.length+' | Trajectories: '+trajectories.length,'','| Phase | States | Found | Nodes | Replay ms | Fork ms | Speedup | Old replay steps | New replay steps | Cache hits | Cache misses |','|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',...groups.map(g=>'| '+[g.phase,g.n,g.found,g.nodes,g.oldMs.toFixed(2),g.newMs.toFixed(2),g.speedup?.toFixed(2)??'—',g.oldReplay,g.newReplay,g.hits,g.misses].join(' | ')+' |'),'','Times include root restoration and exclude final independent witness replay. New replay steps include two root replays; fork transitions are not replay steps. Cache hits refer to full visible-list lookups, not individual DDA rays. Missing phases retained; no population claims.'].join('\n');
mkdirSync('fork-results',{recursive:true});writeFileSync('fork-results/results.json',JSON.stringify({rows,trajectories,known,groups},null,2));writeFileSync('fork-results/report.md',md);console.log(md);
