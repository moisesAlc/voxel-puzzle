import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {permutations} from '../src/cognitive-calibration.mjs';
import {cognitiveAgent} from '../src/cognitive-agents.mjs';
import {recoverableAgent} from '../src/cognitive-recoverable.mjs';
import {mentalAgent} from '../src/cognitive-mental.mjs';
import {deductiveAgent} from '../src/cognitive-deductive.mjs';
import {p02Fixture} from '../src/micro-p02.mjs';
import {familyFixture,FAMILIES} from '../src/strategic-families.mjs';
import {simulateGame} from '../src/gameplay-simulator.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
const group=process.argv[2],hs={h01:[0,1],h23:[2,3],h45:[4,5]}[group],rows=[];
if(!hs)throw Error('group');const start=performance.now();
for(const kind of ['p02',...Object.keys(FAMILIES)]){const p=kind==='p02'?p02Fixture():familyFixture(kind);
 for(const h of hs)for(const perm of permutations([0,1,2,3])){
  const stacks=perm.map(i=>p.stacks[i]),row={kind,h,perm};
  for(const version of ['original','recoverable','mental','deductive']){
   const policy=version==='original'?cognitiveAgent('h'+h):version==='recoverable'?recoverableAgent(h):version==='mental'?mentalAgent(h):deductiveAgent(h);
   const t=performance.now(),r=simulateGame(p.model,stacks,policy,{activeSlots:4,maxActions:1500,cacheEnabled:true});
   const {history,...metrics}=r;row[version]={...metrics,stats:policy.stats(),ms:performance.now()-t};
  }rows.push(row);
 }}
assert.equal(rows.length,288);
const summary={};for(const r of rows){const k=r.kind+':H'+r.h,x=summary[k]??={n:0,originalWins:0,recoverableWins:0,mentalWins:0,deductiveWins:0,blocked:0,other:0,nodes:0,hits:0,cuts:0,deductions:0,forced:0,ambiguous:0,protected:0,missingCapacity:0,deductiveMs:0,originalMs:0,recoverableMs:0,mentalMs:0};
 x.n++;for(const v of ['original','recoverable','mental','deductive']){x[v+'Wins']+=Number(r[v].status==='won');x[v+'Ms']+=r[v].ms;}
 const a=r.deductive;x.blocked+=Number(a.status==='blocked');x.other+=Number(!['won','blocked'].includes(a.status));x.nodes+=a.stats.nodes;x.hits+=a.stats.cacheHits;x.cuts+=a.stats.cuts;for(const k of ['deductions','forced','ambiguous','protected','missingCapacity'])x[k]+=a.stats[k];}
mkdirSync('deductive-results',{recursive:true});writeFileSync('deductive-results/'+group+'.json',JSON.stringify({group,elapsedMs:performance.now()-start,summary,rows},null,2));console.log(JSON.stringify({group,elapsedMs:performance.now()-start,summary}));
