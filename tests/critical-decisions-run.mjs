import {mkdirSync,writeFileSync} from 'node:fs';
import {generateStrategicPuzzle} from '../src/strategic-cube.mjs';
import {generateRiskStacks} from '../src/risk-stacks.mjs';
import {sampleCertificate,analyzeDecision,summarizeDecisions} from '../src/critical-decisions.mjs';
const seeds=(process.env.BENCH_SEEDS||'1,2,3').split(',').map(Number);
if(!seeds.length||new Set(seeds).size!==seeds.length||seeds.some(s=>!Number.isSafeInteger(s)||s<0||s>0xffffffff))throw Error('Invalid seeds');
const rows=[],rejected=[];
for(const seed of seeds){
 const b=generateStrategicPuzzle({modelSeed:seed,collectorSeed:seed});
 if(!b.ok){rejected.push({seed,reason:b.reason});continue;}
 const p=generateRiskStacks(b.model,b,{seed});
 if(!p.ok){rejected.push({seed,reason:p.reason});continue;}
 for(const [variant,q] of [['original',b],['matched',p.matched],['risk',p]]){
  const snapshots=sampleCertificate(b.model,q.stacks,q.certificate,{thresholds:[0,.34,.67]});
  for(const snapshot of snapshots){
   const decision=analyzeDecision(snapshot,{maxDepth:5,maxNodes:24,rolloutActions:1000,seed});
   rows.push({seed,variant,snapshot,decision});
   console.log('GP-13.8.4 '+JSON.stringify({seed,variant,...summarizeDecisions([decision])}));
  }
 }
}
const groups=['original','matched','risk'].map(variant=>({variant,...summarizeDecisions(rows.filter(r=>r.variant===variant).map(r=>r.decision))}));
const md=['# GP-13.8.4 — Counterfactual analysis','','| Variant | States | Branches | Critical | Tactical | Strategic candidates | Immediate blocks | Risky | Recoverable | Inconclusive |','|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|',...groups.map(g=>'| '+[g.variant,g.states,g.branches,g.critical,g.tactical,g.strategicCandidates,g.immediateBlocks,g.risky,g.recoverable,g.inconclusive].join(' | ')+' |'),'','## Temporal distribution',...groups.map(g=>g.variant+': '+JSON.stringify(g.phases)),'','Rejected: '+JSON.stringify(rejected),'','Selection-only search depth 5, 24 nodes per branch; two observation-only rollouts up to 1000 actions each. Sampled reference-path states, five slots. A block witness is not inevitable loss unless the immediate child is terminal. Tactical and strategic-candidate labels are operational proxies and may overlap. Recovery lower bound conditional on observed risky branches. No exhaustive or population claims.'].join('\n');
mkdirSync('decision-results',{recursive:true});writeFileSync('decision-results/results.json',JSON.stringify({seeds,rows,groups,rejected},null,2));writeFileSync('decision-results/report.md',md);console.log(md);
if(rejected.length||rows.length!==seeds.length*9)throw Error('Incomplete panel');
