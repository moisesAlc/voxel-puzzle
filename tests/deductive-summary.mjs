import {readdirSync,readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const groups=readdirSync('deductive-results',{recursive:true}).filter(f=>f.endsWith('.json')).map(f=>JSON.parse(readFileSync('deductive-results/'+f,'utf8')));assert.equal(groups.length,3);
const rows=groups.flatMap(g=>g.rows);assert.equal(rows.length,864);assert.equal(new Set(rows.map(r=>JSON.stringify([r.kind,r.h,r.perm]))).size,864);
const result={configurations:rows.length,trajectories:rows.length*4,groups:groups.map(g=>({group:g.group,elapsedMs:g.elapsedMs})),summary:Object.assign({},...groups.map(g=>g.summary))};console.log(JSON.stringify(result));writeFileSync('deductive-summary.json',JSON.stringify(result,null,2));
