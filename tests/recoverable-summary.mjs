import {readdirSync,readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const files=readdirSync('recoverable-results',{recursive:true}).filter(f=>f.endsWith('.json'));
const groups=files.map(f=>JSON.parse(readFileSync('recoverable-results/'+f,'utf8')));assert.equal(groups.length,3);
const rows=groups.flatMap(g=>g.rows);assert.equal(rows.length,864);assert.equal(new Set(rows.map(r=>JSON.stringify([r.kind,r.h,r.perm]))).size,864);
const sums={};for(const g of groups)Object.assign(sums,g.summary);
const result={pairs:rows.length,trajectories:rows.length*2,groups:groups.map(g=>({group:g.group,elapsedMs:g.elapsedMs})),summary:sums};console.log(JSON.stringify(result));writeFileSync('recoverable-summary.json',JSON.stringify(result,null,2));
