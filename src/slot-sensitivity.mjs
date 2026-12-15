// GP-13.8.2: paired slot sensitivity with unchanged geometry/queues/policies.
import {AGENTS,summarizeTrials} from './strategic-benchmark.mjs';
import {validateSpatialLevel} from './spatial-solvability.mjs';
import {generateStrategicPuzzle} from './strategic-cube.mjs';
import {runAgent} from './gameplay-agents.mjs';
export const LIMITS=Object.freeze([2,3,4,5]);
export function summarizeSensitivity(rows){
 const groups=['heart','strategic-cube'].flatMap(model=>LIMITS.flatMap(activeSlots=>AGENTS.map(agent=>{
  const rs=rows.filter(r=>r.model===model&&r.activeSlots===activeSlots&&r.agent===agent);
  const mean=k=>rs.length?rs.reduce((s,r)=>s+r[k],0)/rs.length:null;
  return {model,activeSlots,agent,...summarizeTrials(rs),meanPlayerActions:mean('playerActions'),meanOccupancyFraction:mean('meanOccupancyFraction')};
 })));
 const paired=groups.filter(g=>g.activeSlots!==5).map(g=>{
  const current=rows.filter(r=>r.model===g.model&&r.agent===g.agent&&r.activeSlots===g.activeSlots);
  const pairs=current.map(r=>[r,rows.find(b=>b.model===r.model&&b.agent===r.agent&&b.seed===r.seed&&b.activeSlots===5)]).filter(([,b])=>b);
  return {model:g.model,agent:g.agent,activeSlots:g.activeSlots,n:pairs.length,winToBlock:pairs.filter(([r,b])=>b.status==='won'&&r.status==='blocked').length,winToNonwin:pairs.filter(([r,b])=>b.status==='won'&&r.status!=='won').length,nonwinToWin:pairs.filter(([r,b])=>b.status!=='won'&&r.status==='won').length,winGap:pairs.length?pairs.reduce((s,[r,b])=>s+Number(r.status==='won')-Number(b.status==='won'),0)/pairs.length:null};
 });
 return {groups,paired};
}
export function benchmarkSlots(heart,{seeds=[1,2,3],maxActions=3000,profile='normal'}={}){
 if(!Array.isArray(seeds)||!seeds.length||new Set(seeds).size!==seeds.length||seeds.some(s=>!Number.isSafeInteger(s)||s<0||s>0xffffffff)||!Number.isSafeInteger(maxActions)||maxActions<1)throw Error('Invalid benchmark settings');
 const rows=[],configs=[],rejected=[];
 for(const seed of seeds){
  const hp=validateSpatialLevel(heart,{seed,profile,cameras:undefined,maxChecks:20000});
  // GP-13.7 used default aspect 1 for Heart; preserve that exact control.
  const cp=generateStrategicPuzzle({modelSeed:seed,collectorSeed:seed,profile,aspect:.8,maxChecks:20000});
  for(const [id,model,p] of [['heart',heart,hp],['strategic-cube',cp.model,cp]]){
   if(!p.ok){rejected.push({model:id,seed,reason:p.reason});continue;}
   configs.push({model:id,seed,voxels:model.voxels.length,modelSeed:id==='heart'?null:seed,collectorSeed:seed,agentSeed:seed,profile});
   for(const activeSlots of LIMITS)for(const agent of AGENTS){
    const {history,...r}=runAgent(agent,model,p.stacks,{seed,activeSlots,cameras:p.certificate.cameras,minSamples:p.certificate.minSamples,maxActions,...(agent==='reference'?{certificate:p.certificate}:{})});
    if(r.activeSlots!==activeSlots||r.maxOccupied>activeSlots||r.status==='invalid'||r.policyError||agent==='reference'&&r.status!=='won')throw Error('Sensitivity integrity failure: '+JSON.stringify({id,seed,agent,activeSlots,r}));
    rows.push({model:id,seed,...r});
   }
  }
 }
 return {version:1,seeds,profile,maxActions,configs,rejected,rows,...summarizeSensitivity(rows)};
}
export function sensitivityReport(r){
 const f=x=>x==null?'—':x.toFixed(2),pct=x=>x==null?'—':(100*x).toFixed(1)+'%',ci=x=>x?x.map(pct).join(' – '):'—';
 return ['# GP-13.8.2 — Slot sensitivity','', 'Seeds: '+r.seeds.join(', ')+' | Profile: '+r.profile+' | Trials: '+r.rows.length+' | Certified configurations: '+r.configs.length,'','| Model | Slots | Agent | n | Wins | Win rate (Wilson 95%) | Blocks | Budget | Stopped | Player actions | Rotations | Occupancy fraction | Collection | Voxels/action |','|---|---:|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|',...r.groups.map(g=>'| '+[g.model,g.activeSlots,g.agent,g.n,g.wins,pct(g.winRate)+' ('+ci(g.winCI95)+')',g.blocked,g.budgetExhausted,g.policyStopped,f(g.meanPlayerActions),f(g.all.rotations),pct(g.meanOccupancyFraction),pct(g.all.collectionFraction),f(g.voxelsPerAction)].join(' | ')+' |'),'','## Paired changes relative to five slots','| Model | Slots | Agent | n | Win to block | Win to non-win | Non-win to win | Win gap |','|---|---:|---|---:|---:|---:|---:|---:|',...r.paired.map(p=>'| '+[p.model,p.activeSlots,p.agent,p.n,p.winToBlock,p.winToNonwin,p.nonwinToWin,pct(p.winGap)].join(' | ')+' |'),'','Rejected configurations: '+JSON.stringify(r.rejected),'','Fixed seeds; Wilson intervals descriptive. All-trial averages, player actions = selection + rotation. Reference is a sequential certificate control; instant arrivals and discrete rotations remain simulation abstractions. Only enabled slot count changes within each matched configuration.',''].join('\n');
}
