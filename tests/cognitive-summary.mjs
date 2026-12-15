import {readdirSync,readFileSync,writeFileSync} from 'node:fs';
const files=readdirSync('cognitive-results',{recursive:true}).filter(f=>f.endsWith('.json'));
const groups=files.map(f=>JSON.parse(readFileSync('cognitive-results/'+f,'utf8'))),rows=groups.flatMap(g=>g.rows);
if(groups.length!==6)throw Error('Missing benchmark group');
const table=[];for(const kind of [...new Set(rows.map(r=>r.kind))])for(const activeSlots of [...new Set(rows.map(r=>r.activeSlots))]){
 const a=rows.filter(r=>r.kind===kind&&r.activeSlots===activeSlots),h=a.filter(r=>/^h[0-5]$/.test(r.agent)).sort((a,b)=>a.agent.localeCompare(b.agent));
 table.push({kind,activeSlots,horizons:h.map(r=>({agent:r.agent,status:r.status,ms:r.ms,nodes:r.stats.nodes,cuts:r.stats.cuts})),gainH5vsH0:Number(h.at(-1)?.status==='won')-Number(h[0]?.status==='won')});
}
const result={groups:groups.map(g=>({group:g.group,elapsedMs:g.elapsedMs,n:g.rows.length})),total:rows.length,table};console.log(JSON.stringify(result));writeFileSync('cognitive-summary.json',JSON.stringify(result,null,2));
