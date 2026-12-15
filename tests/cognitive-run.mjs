import {performance} from 'node:perf_hooks';
import {mkdirSync,writeFileSync} from 'node:fs';
import {COGNITIVE,cognitiveAgent} from '../src/cognitive-agents.mjs';
import {simulateGame} from '../src/gameplay-simulator.mjs';
import {buildP02,verifyP02Win} from '../src/micro-p02.mjs';
import {FAMILIES,buildFamily} from '../src/strategic-families.mjs';
import {runAgent} from '../src/gameplay-agents.mjs';
const group=process.argv[2],full=process.argv[3]==='full';
const groups={fast:['impulsive','conservative','economic','explorer','greedy','strategic','random'],causal:['causal'],h01:['h0','h1'],h23:['h2','h3'],h45:['h4','h5'],control:['reference']};
if(!groups[group])throw Error('Unknown group');
const rows=[];const start=performance.now();
for(const kind of ['p02',...Object.keys(FAMILIES)])for(const activeSlots of full?[4,5,6]:[4]){
 const p=kind==='p02'?buildP02({activeSlots}):buildFamily(kind,{activeSlots});if(!p.ok)throw Error(p.reason);
 for(const agent of groups[group])for(const seed of agent==='random'?(full?[1,2,3,4,5,6,7,8,9,10]:[1,2,3]):[1]){
  const t=performance.now();let result,stats=null;
  if(agent==='reference')result={status:verifyP02Win(p,p.certificate)?'won':'invalid',...p.certificate.metrics};
  else if(COGNITIVE.includes(agent)){const policy=cognitiveAgent(agent,{maxNodes:4096});result=simulateGame(p.model,p.stacks,policy,{activeSlots,cameras:p.certificate.cameras,maxActions:1500,cacheEnabled:true});stats=policy.stats();}
  else result=runAgent(agent,p.model,p.stacks,{activeSlots,cameras:p.certificate.cameras,maxActions:1500,cacheEnabled:true,seed});
  const {history,...metrics}=result;const row={kind,activeSlots,agent,seed,ms:performance.now()-t,stats,...metrics};rows.push(row);console.log(JSON.stringify(row));
 }
}
mkdirSync('cognitive-results',{recursive:true});writeFileSync('cognitive-results/'+group+'.json',JSON.stringify({group,full,elapsedMs:performance.now()-start,rows},null,2));
