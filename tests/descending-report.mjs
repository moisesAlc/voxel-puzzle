import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {DESCENDING,buildDescending,analyzeDescending} from '../src/p02-progression.mjs';
import {runAgent} from '../src/gameplay-agents.mjs';
const rows=[];
for(const kind of [...Object.keys(DESCENDING),'p02'])for(const activeSlots of [4,5,6]){
 const p=buildDescending(kind,{activeSlots});assert.ok(p.ok,p.reason);
 const agents=[];
 for(const agent of ['random','greedy','strategic'])for(const seed of [1,2,3,4,5,6,7,8,9,10]){
  const {history,...r}=runAgent(agent,p.model,p.stacks,{activeSlots,seed,cameras:p.certificate.cameras,maxActions:1500,cacheEnabled:true});agents.push({seed,...r});
 }
 const analysis=analyzeDescending(p,{activeSlots});
 const summary=['random','greedy','strategic'].map(agent=>{const a=agents.filter(r=>r.agent===agent);return {agent,n:a.length,wins:a.filter(r=>r.status==='won').length,blocked:a.filter(r=>r.status==='blocked').length,other:a.filter(r=>!['won','blocked'].includes(r.status)).length,meanMaxOccupied:a.reduce((s,r)=>s+r.maxOccupied,0)/a.length,meanOccupancy:a.reduce((s,r)=>s+r.meanOccupancyFraction,0)/a.length};});
 rows.push({...analysis,referenceMaxOccupied:p.certificate.metrics.maxOccupied,summary,agents});
 console.log(JSON.stringify({kind,activeSlots,preGateRisk:analysis.preGateRisk,choices:analysis.choices.map(c=>({first:c.first,status:c.status,risk:c.preGateRisk})),referenceMaxOccupied:p.certificate.metrics.maxOccupied,summary}));
}
mkdirSync('descending-results',{recursive:true});writeFileSync('descending-results/report.json',JSON.stringify(rows,null,2));
const four=rows.filter(r=>r.activeSlots===4),profiles=new Set(four.map(r=>JSON.stringify(r.summary.map(s=>[s.wins,s.blocked,s.meanOccupancy]))));assert.ok(profiles.size>1,'No measurable agent differences');
