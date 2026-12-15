// GP-13.7: paired configuration-level benchmark; no game runtime changes.
import {runAgent} from './gameplay-agents.mjs';
import {validateSpatialLevel} from './spatial-solvability.mjs';
import {generateStrategicPuzzle} from './strategic-cube.mjs';
export const AGENTS=Object.freeze(['random','greedy','strategic','reference']);
export function wilson95(wins,n){
 if(!Number.isSafeInteger(n)||n<0||!Number.isSafeInteger(wins)||wins<0||wins>n)throw Error('Invalid binomial counts');
 if(!n)return null;
 const z=1.959963984540054,p=wins/n,d=1+z*z/n,c=(p+z*z/(2*n))/d,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;
 return [Math.max(0,c-h),Math.min(1,c+h)];
}
const mean=a=>a.length?a.reduce((s,n)=>s+n,0)/a.length:null;
export function summarizeTrials(rows){
 const n=rows.length, wins=rows.filter(r=>r.status==='won'),blocked=rows.filter(r=>r.status==='blocked').length;
 const metrics=['actions','selections','rotations','usefulRotations','ticks','idleTicks','meanOccupied','maxOccupied','meanWaitingRotation','meanWaitingExposure','collectionFraction'];
 const averages=rs=>Object.fromEntries(metrics.map(k=>[k,mean(rs.map(r=>r[k]).filter(Number.isFinite))]));
 return {n,wins:wins.length,blocked,budgetExhausted:rows.filter(r=>r.status==='budget-exhausted').length,policyStopped:rows.filter(r=>r.status==='policy-stopped').length,invalid:rows.filter(r=>r.status==='invalid'||r.policyError).length,winRate:n?wins.length/n:null,winCI95:wilson95(wins.length,n),blockRate:n?blocked/n:null,blockCI95:wilson95(blocked,n),all:averages(rows),wonOnly:averages(wins),voxelsPerAction:mean(rows.filter(r=>r.actions>0).map(r=>r.collected/r.actions)),wonVoxelsPerAction:mean(wins.filter(r=>r.actions>0).map(r=>r.collected/r.actions))};
}
// Every configuration uses identical stacks/cameras/threshold for all agents.
// One random policy seed per configuration avoids pseudo-replication of
// deterministic agents. Configuration seeds are a fixed panel, not IID samples.
export function benchmarkModels(heart,{seeds=[1,2,3,4,5],maxActions=3000,profile='normal'}={}){
 if(!Array.isArray(seeds)||!seeds.length||new Set(seeds).size!==seeds.length||seeds.some(s=>!Number.isSafeInteger(s)||s<0||s>0xffffffff)||!Number.isSafeInteger(maxActions)||maxActions<1)throw Error('Invalid benchmark settings');
 const rows=[],rejected=[],configs=[];
 for(const seed of seeds){
  const hp=validateSpatialLevel(heart,{seed,profile,aspect:.8,maxChecks:20000});
  const cp=generateStrategicPuzzle({modelSeed:seed,collectorSeed:seed,profile,aspect:.8,maxChecks:20000});
  for(const [id,model,p] of [['heart',heart,hp],['strategic-cube',cp.model,cp]]){
   if(!p.ok){rejected.push({model:id,seed,reason:p.reason});continue;}
   configs.push({model:id,seed,modelSeed:id==='heart'?null:seed,collectorSeed:seed,profile,agentSeed:seed,voxels:model.voxels.length});
   for(const agent of AGENTS){
    const {history,...r}=runAgent(agent,model,p.stacks,{seed,cameras:p.certificate.cameras,minSamples:p.certificate.minSamples,maxActions,...(agent==='reference'?{certificate:p.certificate}:{})});
    if(r.status==='invalid'||r.policyError||agent==='reference'&&r.status!=='won')throw Error('Benchmark integrity failure: '+id+' '+seed+' '+agent+' '+JSON.stringify(r));
    rows.push({model:id,seed,...r});
   }
  }
 }
 const groups=['heart','strategic-cube'].flatMap(model=>AGENTS.map(agent=>({model,agent,...summarizeTrials(rows.filter(r=>r.model===model&&r.agent===agent))})));
 const paired=['heart','strategic-cube'].map(model=>{
  const pairs=configs.filter(c=>c.model===model).map(c=>{const rs=rows.filter(r=>r.model===model&&r.seed===c.seed);return {random:rs.find(r=>r.agent==='random').status==='won',strategic:rs.find(r=>r.agent==='strategic').status==='won'};});
  return {model,n:pairs.length,strategicOnly:pairs.filter(p=>p.strategic&&!p.random).length,randomOnly:pairs.filter(p=>p.random&&!p.strategic).length,bothWin:pairs.filter(p=>p.random&&p.strategic).length,neitherWin:pairs.filter(p=>!p.random&&!p.strategic).length,winGap:pairs.length?mean(pairs.map(p=>Number(p.strategic)-Number(p.random))):null};
 });
 return {version:1,profile,seeds:[...seeds],maxActions,configs,rejected,rows,groups,paired};
}
export function markdownReport(report){
 const f=(v,d=2)=>v===null||v===undefined?'—':v.toFixed(d),pct=v=>v===null?'—':f(v*100,1)+'%',ci=v=>v?v.map(pct).join(' – '):'—';
 return ['# GP-13.7 — Comparative benchmark','', 'Profile: '+report.profile+' | Seeds: '+report.seeds.join(', ')+' | Common-agent action cap: '+report.maxActions,'','Certified configurations: '+report.configs.length+' | Rejected: '+report.rejected.length+' | Trials: '+report.rows.length,'','| Model | Agent | n | Wins | Win % | Wilson 95% | Blocks | Block % (95% CI) | Budget | Stopped | Actions (wins) | Rotations (wins) | Occupancy (wins) | Voxels/action (wins) |','|---|---|---:|---:|---:|---|---:|---|---:|---:|---:|---:|---:|---:|',...report.groups.map(g=>'| '+[g.model,g.agent,g.n,g.wins,pct(g.winRate),ci(g.winCI95),g.blocked,pct(g.blockRate)+' ('+ci(g.blockCI95)+')',g.budgetExhausted,g.policyStopped,f(g.wonOnly.actions),f(g.wonOnly.rotations),f(g.wonOnly.meanOccupied),f(g.wonVoxelsPerAction)].join(' | ')+' |'),'','## Paired strategic vs random',...report.paired.map(p=>'- '+p.model+': n='+p.n+', strategic-only wins='+p.strategicOnly+', random-only wins='+p.randomOnly+', both win='+p.bothWin+', neither wins='+p.neitherWin+', win gap='+pct(p.winGap)),'','## Rejected configurations',...report.rejected.map(r=>'- '+r.model+' seed '+r.seed+': '+r.reason),'','Wilson intervals are descriptive binomial intervals; fixed seeds are not an IID sample of all puzzles. Reference is a certified control, not a fair competitive agent; its own replay budget applies. Efficiency counts discrete actions, not elapsed game time. Win-only averages exclude failed games; raw JSON includes all-trial averages and per-trial metrics. Results conditional on certified configurations; no rejection is counted as a defeat.',''].join('\n');
}
