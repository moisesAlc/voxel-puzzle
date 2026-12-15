import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {buildP02,constructP02Win,verifyP02Win} from '../src/micro-p02.mjs';
import {relaxedReachability} from '../src/dilemma-analysis.mjs';
import {runAgent} from '../src/gameplay-agents.mjs';
const p=buildP02();assert.ok(p.ok,JSON.stringify(p));
const rows=[];
for(const activeSlots of [4,5,6]){
 const good=constructP02Win(p,{activeSlots,first:0}),bad=activeSlots===4?null:constructP02Win(p,{activeSlots,first:1});
 assert.ok(verifyP02Win(p,good));if(bad)assert.ok(verifyP02Win(p,bad));
 const agents=['greedy','strategic','random'].map(kind=>{const {history,...r}=runAgent(kind,p.model,p.stacks,{activeSlots,seed:1,cameras:p.certificate.cameras,maxActions:3000});return r;});
 rows.push({activeSlots,good:good.metrics,bad:bad?.metrics??p.contrast.loss,agents});
}
mkdirSync('p02-results',{recursive:true});writeFileSync('p02-results/report.json',JSON.stringify({rows,certificate:p.certificate,contrast:p.contrast},null,2));console.log(JSON.stringify(rows));
