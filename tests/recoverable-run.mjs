import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {permutations} from '../src/cognitive-calibration.mjs';
import {cognitiveAgent} from '../src/cognitive-agents.mjs';
import {recoverableAgent} from '../src/cognitive-recoverable.mjs';
import {p02Fixture} from '../src/micro-p02.mjs';
import {familyFixture,FAMILIES} from '../src/strategic-families.mjs';
import {simulateGame} from '../src/gameplay-simulator.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
const group=process.argv[2],hs={h01:[0,1],h23:[2,3],h45:[4,5]}[group],rows=[];
if(!hs)throw Error('group');
const start=performance.now();
for(const kind of ['p02',...Object.keys(FAMILIES)]){const p=kind==='p02'?p02Fixture():familyFixture(kind);
 for(const h of hs)for(const perm of permutations([0,1,2,3])){
  const stacks=perm.map(i=>p.stacks[i]),pair={kind,h,perm};
  for(const version of ['before','after']){
   const policy=version==='before'?cognitiveAgent('h'+h):recoverableAgent(h,{seed:1});
   const t=performance.now(),r=simulateGame(p.model,stacks,policy,{activeSlots:4,maxActions:1500,cacheEnabled:true});
   const {history,...metrics}=r;pair[version]={...metrics,stats:policy.stats(),ms:performance.now()-t};
  }rows.push(pair);
 }}
assert.equal(rows.length,288);
const summary={};
for(const r of rows){const k=r.kind+':H'+r.h,x=summary[k]??={n:0,beforeWins:0,afterWins:0,improved:0,worsened:0,beforeBlocked:0,afterBlocked:0,beforeOther:0,afterOther:0,beforeNodes:0,afterNodes:0,afterHits:0,afterCuts:0,ambiguous:0,unknown:0,beforeMs:0,afterMs:0};
 x.n++;const b=r.before,a=r.after;x.beforeWins+=Number(b.status==='won');x.afterWins+=Number(a.status==='won');x.improved+=Number(b.status!=='won'&&a.status==='won');x.worsened+=Number(b.status==='won'&&a.status!=='won');
 x.beforeBlocked+=Number(b.status==='blocked');x.afterBlocked+=Number(a.status==='blocked');x.beforeOther+=Number(!['won','blocked'].includes(b.status));x.afterOther+=Number(!['won','blocked'].includes(a.status));x.beforeNodes+=b.stats.nodes;x.afterNodes+=a.stats.nodes;x.afterHits+=a.stats.cacheHits;x.afterCuts+=a.stats.cuts;x.ambiguous+=a.stats.ambiguous;x.unknown+=a.stats.unknownDecisions;x.beforeMs+=b.ms;x.afterMs+=a.ms;}
mkdirSync('recoverable-results',{recursive:true});writeFileSync('recoverable-results/'+group+'.json',JSON.stringify({group,elapsedMs:performance.now()-start,summary,rows},null,2));console.log(JSON.stringify({group,elapsedMs:performance.now()-start,summary}));
