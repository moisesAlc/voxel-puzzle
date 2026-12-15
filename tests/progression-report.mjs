import {PROGRESSION,buildProgression,assessProgression} from '../src/strategic-progression.mjs';
import {runAgent} from '../src/gameplay-agents.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
const rows=[];
for(const kind of Object.keys(PROGRESSION))for(const activeSlots of [4,5,6]){
 const p=buildProgression(kind,{activeSlots});if(!p.ok)throw Error(p.reason);
 const agents=['greedy','strategic','random'].map(a=>{const {history,...r}=runAgent(a,p.model,p.stacks,{activeSlots,cameras:p.certificate.cameras,maxActions:1500,seed:1});return r;});
 rows.push({...assessProgression(p,{activeSlots}),agents});
}
mkdirSync('progression-results',{recursive:true});writeFileSync('progression-results/report.json',JSON.stringify(rows,null,2));console.log(JSON.stringify(rows));
