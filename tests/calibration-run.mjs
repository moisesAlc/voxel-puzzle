import {control,oracle,evaluateControl,auditPermutation,permutations} from '../src/cognitive-calibration.mjs';
import {planPreview,cognitiveAgent} from '../src/cognitive-agents.mjs';
import {p02Fixture} from '../src/micro-p02.mjs';
import {familyFixture,FAMILIES} from '../src/strategic-families.mjs';
import {simulateGame} from '../src/gameplay-simulator.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
const group=process.argv[2],rows=[];
if(group==='controls'){
 for(let d=0;d<=5;d++)for(let h=0;h<=5;h++){const g=control(d);rows.push({depth:d,h,oracle:oracle(g),calibrated:evaluateControl(g,h),legacyProxy:evaluateControl(g,h,{legacy:true})});}
}else{
 const hs={h01:[0,1],h23:[2,3],h45:[4,5]}[group];if(!hs)throw Error('group');
 for(const kind of ['p02',...Object.keys(FAMILIES)]){const p=kind==='p02'?p02Fixture():familyFixture(kind);
 for(const h of hs)for(const perm of permutations([0,1,2,3])){const policy=cognitiveAgent('h'+h),r=simulateGame(p.model,perm.map(i=>p.stacks[i]),policy,{activeSlots:4,maxActions:1500,cacheEnabled:true});const {history,...metrics}=r;rows.push({kind,h,perm,stats:policy.stats(),...metrics});}}
}
mkdirSync('calibration-results',{recursive:true});writeFileSync('calibration-results/'+group+'.json',JSON.stringify(rows,null,2));
console.log(JSON.stringify(group==='controls'?rows:rows.reduce((a,r)=>{const k=r.kind+':H'+r.h;const x=a[k]??={wins:0,blocked:0,other:0,n:0,nodes:0,hits:0,cuts:0};x.n++;x.wins+=Number(r.status==='won');x.blocked+=Number(r.status==='blocked');x.other+=Number(!['won','blocked'].includes(r.status));x.nodes+=r.stats.nodes;x.hits+=r.stats.cacheHits;x.cuts+=r.stats.cuts;return a;},{})));
