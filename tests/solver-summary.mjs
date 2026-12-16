import assert from 'node:assert/strict';
import {readdirSync,readFileSync,writeFileSync} from 'node:fs';
const rows=readdirSync('solver-results',{recursive:true}).filter(f=>f.endsWith('.json')).map(f=>JSON.parse(readFileSync('solver-results/'+f,'utf8')));
assert.equal(rows.length,42);assert.equal(new Set(rows.map(r=>r.kind+':'+r.slots)).size,42);
const summary=rows.map(({kind,slots,elapsedMs,metrics})=>({kind,slots,elapsedMs,...metrics}));
assert.ok(summary.find(r=>r.kind==='p02'&&r.slots===4).criticalDecisions>0);
console.log(JSON.stringify({configurations:rows.length,summary}));writeFileSync('solver-summary.json',JSON.stringify(summary,null,2));
