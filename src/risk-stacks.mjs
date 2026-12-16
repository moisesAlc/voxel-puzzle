// GP-13.8.3: experimental certified risk-prefix generator.
import {structuralMetrics} from './structural-metrics.mjs';
import {verifySpatialWitness,findSpatialWitness} from './spatial-solvability.mjs';
import {traceExposure} from './strategic-dependencies.mjs';
import {distributeQueue} from './four-stacks.mjs';
import {createSimulator,replayCertificate} from './gameplay-simulator.mjs';
import {seededRandom} from './gameplay-agents.mjs';
export function generateRiskStacks(model,baseline,{seed=1,maxChecks=20000}={}){
 const random=seededRandom(seed);
 const fail=reason=>({ok:false,status:'unproven',reason});
 if(!baseline?.ok||!verifySpatialWitness(model,baseline.stacks,baseline.certificate).ok)return fail('Baseline certificate required');
 const hidden=new Set(structuralMetrics(model).hiddenColors);
 if(!hidden.size)return fail('No initially buried color');
 const queue=[],offsets=[0,0,0,0];
 for(const a of baseline.certificate.actions)if(a.type==='select')queue.push({...baseline.stacks[a.stack][offsets[a.stack]++]});
 // Preserve the original batch capacities where possible. Split only buried
 // batches when needed to provide five independently selectable risk tokens.
 let splits=0;
 while(queue.filter(q=>hidden.has(q.c)).length<5){
  const i=queue.findIndex(q=>hidden.has(q.c)&&q.n>1);
  if(i<0)return fail('Insufficient buried demand for five-slot trap');
  const q=queue[i],n=q.n>5?5:Math.floor(q.n/2);
  queue.splice(i,1,{c:q.c,n},{c:q.c,n:q.n-n});splits++;
 }
 const riskIndices=queue.map((q,i)=>hidden.has(q.c)?i:-1).filter(i=>i>=0).slice(0,5);
 const riskSet=new Set(riskIndices),lastRisk=riskIndices.at(-1);
 const order=[0,1,2,3];
 for(let i=3;i>0;i--){const j=Math.floor(random()*(i+1));[order[i],order[j]]=[order[j],order[i]];}
 const safe=order[0],riskPiles=order.slice(1),stacks=Array.from({length:4},()=>[]),solution=[],trap=[];
 let r=0;
 for(let i=0;i<queue.length;i++){
  let pile;
  if(riskSet.has(i)){pile=riskPiles[r++%3];trap.push(pile);}
  else if(i<lastRisk)pile=safe;
  else pile=order[Math.floor(random()*4)];
  stacks[pile].push({...queue[i]});solution.push(pile);
 }
 const options={cameras:baseline.certificate.cameras,minSamples:baseline.certificate.minSamples,maxChecks};
 const proof=findSpatialWitness(model,stacks,solution,options);
 if(!proof.ok||!verifySpatialWitness(model,stacks,proof.certificate).ok)return fail('Strategic witness not verified: '+(proof.reason||'replay'));
 // Verify an explicit losing prefix and a full winning alternative under
 // identical mechanics, for every experimental limit. No search failure
 // is counted as proof of a block.
 const consequences=[];
 for(const activeSlots of [2,3,5]){
  const sim=createSimulator(model,stacks,{...options,activeSlots});
  const actions=trap.slice(0,activeSlots).map(stack=>({type:'select',stack}));
  for(const a of actions)if(!sim.step(a).ok)return fail('Risk prefix is not legal');
  const blocked=sim.summary();
  if(blocked.status!=='blocked'||blocked.collected!==0)return fail('Risk prefix did not prove a block');
  const win=replayCertificate(model,stacks,proof.certificate,{activeSlots});
  if(!win.ok)return fail('Winning alternative replay failed');
  consequences.push({activeSlots,losingActions:actions,losingStatus:blocked.status,winningFirstStack:solution[0],winningStatus:win.metrics.status});
 }
 // Attribute actual first-exposure events to piles in the winning replay.
 const pileByVoxel=new Map();let current=-1;
 for(const a of proof.certificate.actions){if(a.type==='select')current=a.stack;else pileByVoxel.set(a.voxel,current);}
 const crossPile=Array.from({length:4},()=>Array(4).fill(0));
 for(const e of traceExposure(model,proof.certificate)){
  const a=pileByVoxel.get(e.removed),b=pileByVoxel.get(e.revealed);
  if(a!==b&&e.from!==e.to)crossPile[a][b]++;
 }
 if(!crossPile[safe].some(Boolean))return fail('No observed cross-pile exposure from safe path');
 // Matched control: same batches, ordinary distribution, certified separately.
 const matched=distributeQueue(queue,seed);
 const mp=findSpatialWitness(model,matched.stacks,matched.solution,options);
 if(!mp.ok||!verifySpatialWitness(model,matched.stacks,mp.certificate).ok)return fail('Matched control not certified');
 return {ok:true,status:'proven',seed,stacks,solution,certificate:proof.certificate,checks:proof.checks,safePile:safe,riskPiles,hiddenColors:[...hidden],riskPrefix:trap,splitCount:splits,crossPile,consequences,matched:{...matched,certificate:mp.certificate}};
}
