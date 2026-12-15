import {mkdirSync,writeFileSync} from 'node:fs';
import {generateStrategicPuzzle} from '../src/strategic-cube.mjs';
import {generateRiskStacks} from '../src/risk-stacks.mjs';
import {runAgent} from '../src/gameplay-agents.mjs';
import {AGENTS,summarizeTrials} from '../src/strategic-benchmark.mjs';
const seeds=(process.env.BENCH_SEEDS||'1,2,3').split(',').map(Number);
if(!seeds.length||new Set(seeds).size!==seeds.length||seeds.some(s=>!Number.isSafeInteger(s)||s<0||s>0xffffffff))throw Error('Invalid seeds');
const rows=[],configs=[],rejected=[],variants=['original','matched','risk'],limits=[5,3,2];
for(const seed of seeds){
 const b=generateStrategicPuzzle({modelSeed:seed,collectorSeed:seed});
 if(!b.ok){rejected.push({seed,reason:b.reason});continue;}
 const p=generateRiskStacks(b.model,b,{seed});
 if(!p.ok){rejected.push({seed,reason:p.reason});continue;}
 configs.push({seed,splitCount:p.splitCount,safePile:p.safePile,riskPiles:p.riskPiles,crossPile:p.crossPile,consequences:p.consequences,variants:{original:{stacks:b.stacks,certificate:b.certificate},matched:p.matched,risk:{stacks:p.stacks,certificate:p.certificate}},model:b.model});
 for(const [variant,q] of [['original',b],['matched',p.matched],['risk',p]])for(const activeSlots of limits)for(const agent of AGENTS){
  const {history,...r}=runAgent(agent,b.model,q.stacks,{seed,activeSlots,cameras:q.certificate.cameras,minSamples:q.certificate.minSamples,maxActions:3000,...(agent==='reference'?{certificate:q.certificate}:{})});
  if(r.status==='invalid'||r.policyError||r.activeSlots!==activeSlots||agent==='reference'&&r.status!=='won')throw Error('Integrity failure '+JSON.stringify({seed,variant,agent,activeSlots,r}));
  rows.push({seed,variant,...r});
 }
}
const groups=variants.flatMap(variant=>limits.flatMap(activeSlots=>AGENTS.map(agent=>({variant,activeSlots,agent,...summarizeTrials(rows.filter(r=>r.variant===variant&&r.activeSlots===activeSlots&&r.agent===agent))}))));
const pct=x=>x==null?'—':(100*x).toFixed(1)+'%',f=x=>x==null?'—':x.toFixed(2);
const md=['# GP-13.8.3 — Risk stacks preliminary benchmark','','Configurations: '+configs.length+' | Trials: '+rows.length+' | Rejected: '+JSON.stringify(rejected),'','| Variant | Slots | Agent | n | Wins | Blocks | Stops | Budget | Win rate | Wilson 95% | Mean rotations | Mean occupancy | Mean collection |','|---|---:|---|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|',...groups.map(g=>'| '+[g.variant,g.activeSlots,g.agent,g.n,g.wins,g.blocked,g.policyStopped,g.budgetExhausted,pct(g.winRate),g.winCI95?.map(pct).join(' – ')||'—',f(g.all.rotations),f(g.all.meanOccupied),pct(g.all.collectionFraction)].join(' | ')+' |'),'','Fixed seed exploratory panel; original vs matched isolates batch splitting, matched vs risk isolates placement. Initial losing prefixes are explicit proofs, not measures of random-agent defeat probability.'].join('\n');
mkdirSync('risk-results',{recursive:true});writeFileSync('risk-results/results.json',JSON.stringify({seeds,configs,rejected,rows,groups},null,2));writeFileSync('risk-results/report.md',md);console.log(md);
if(configs.length!==seeds.length||rows.length!==seeds.length*36)throw Error('Incomplete certified panel');
