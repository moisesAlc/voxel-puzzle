import assert from 'node:assert/strict';
import {readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {COUNTERPROOFS} from '../src/counterproof-families.mjs';
const groups=readdirSync('counterproof-results',{recursive:true}).filter(f=>f.endsWith('.json')).map(f=>JSON.parse(readFileSync('counterproof-results/'+f,'utf8')));
assert.equal(groups.length,48);const rows=groups.flatMap(g=>g.rows);assert.equal(rows.length,10368);assert.equal(new Set(rows.map(r=>JSON.stringify([r.kind,r.h,r.perm,r.architecture]))).size,rows.length);
const families=Object.keys(COUNTERPROOFS).map(kind=>{
 const g=groups.filter(x=>x.kind===kind).sort((a,b)=>a.h-b.h),a=g[0].analysis;
 const architectures=Object.fromEntries(Object.keys(g[0].summary).map(k=>[k,g.map(x=>x.summary[k].wins)]));
 const totals=Object.fromEntries(Object.entries(architectures).map(([k,v])=>[k,v.reduce((a,b)=>a+b,0)]));
 // A robust contrast requires full wins versus full failures for same horizon.
 const contrasts=g.flatMap(x=>Object.keys(x.summary).flatMap(w=>Object.keys(x.summary).filter(l=>x.summary[w].wins===24&&x.summary[l].blocked===24).map(l=>({h:x.h,winner:w,loser:l}))));
 const depth=Object.entries(architectures).flatMap(([k,v])=>v[0]===0&&v.slice(3).some(x=>x===24)?[k]:[]);
 const irreversible=a.choices.filter(x=>x.status==='irreversible').length;
 const realRecovery=a.choices.filter(x=>x.status==='recoverable').length;
 return {kind,totals,architectures,irreversible,realRecovery,choices:a.choices,contrasts,depth,
  status:contrasts.length&&irreversible&&realRecovery?'strategic-contrast-candidate':contrasts.length?'empirical-contrast-only':'not-discriminating',
  // Skill attribution needs targeted controlled counterparts, not just contrast.
  skillValidated:false};
});
const anchorMismatch=rows.filter(r=>r.architecture===63).filter(r=>{const x=rows.find(a=>a.architecture==='deductive'&&a.kind===r.kind&&a.h===r.h&&JSON.stringify(a.perm)===JSON.stringify(r.perm));return x.status!==r.status||x.actions!==r.actions||x.rotations!==r.rotations;}).length;
const result={trajectories:rows.length,families,anchorMismatch};console.log(JSON.stringify(result));writeFileSync('counterproof-summary.json',JSON.stringify(result,null,2));assert.equal(anchorMismatch,0);
