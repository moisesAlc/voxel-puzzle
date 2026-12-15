import {FAMILIES,buildFamily,familyAnalysis} from '../src/strategic-families.mjs';
import {runAgent} from '../src/gameplay-agents.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
const rows=[];
for(const kind of Object.keys(FAMILIES))for(const activeSlots of [4,5,6]){
 const p=buildFamily(kind,{activeSlots});if(!p.ok)throw Error(p.reason);
 const agents=[];for(const agent of ['greedy','strategic','random'])for(const seed of agent==='random'?[1,2,3,4,5,6,7,8,9,10]:[1]){const {history,...r}=runAgent(agent,p.model,p.stacks,{activeSlots,seed,cameras:p.certificate.cameras,maxActions:1500,cacheEnabled:true});agents.push({seed,...r});}
 const row={kind,activeSlots,choices:familyAnalysis(p,{activeSlots}),agents,referencePeak:p.certificate.metrics.maxOccupied};rows.push(row);console.log(JSON.stringify({kind,activeSlots,choices:row.choices,agents:agents.map(a=>({agent:a.agent,seed:a.seed,status:a.status,maxOccupied:a.maxOccupied}))}));
}
mkdirSync('family-results',{recursive:true});writeFileSync('family-results/report.json',JSON.stringify(rows,null,2));
