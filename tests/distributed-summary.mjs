import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const data=[1,2,3].map(s=>JSON.parse(readFileSync('inputs/seed-'+s+'/seed-'+s+'.json','utf8')));
const variants=['original','matched','risk','distributed'],phases=['early','middle','late'];
const groups=variants.flatMap(variant=>phases.map(phase=>{
 const rows=data.flatMap(d=>d.groups).filter(g=>g.variant===variant&&g.phase===phase),sum=k=>rows.reduce((n,g)=>n+g[k],0),risky=sum('risky'),recoverable=sum('recoverable');
 return {variant,phase,seeds:rows.length,states:sum('states'),branches:sum('branches'),critical:sum('critical'),tactical:sum('tactical'),strategic:sum('strategicCandidates'),contrast:sum('strategicContrasts'),risky,recoverable,recovery:risky?recoverable/risky:null};
}));
const md=['# GP-13.8.4.4 — Distributed traps','','| Variant | Phase | Seeds | States | Branches | Critical | Tactical | Strategic | Contrast | Risky | Recoverable | Recovery |','|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',...groups.map(g=>'| '+[g.variant,g.phase,g.seeds,g.states,g.branches,g.critical,g.tactical,g.strategic,g.contrast,g.risky,g.recoverable,g.recovery===null?'—':(100*g.recovery).toFixed(1)+'%'].join(' | ')+' |'),'','## Certification',...data.map(d=>JSON.stringify({seed:d.seed,accepted:d.accepted,reason:d.reason,phases:d.phases,contrasts:d.contrasts,verified:d.verified,trajectories:d.trajectories.length,elapsedMs:d.elapsedMs})),'','Natural trajectory metrics exclude certified anchors. Rejected candidates with valid winning proof may be benchmarked but never counted as accepted. Missing variant is explicit.'].join('\n');
mkdirSync('distributed-summary',{recursive:true});writeFileSync('distributed-summary/report.md',md);writeFileSync('distributed-summary/results.json',JSON.stringify({groups,seeds:data.map(d=>({seed:d.seed,accepted:d.accepted,reason:d.reason,phases:d.phases,contrasts:d.contrasts,verified:d.verified,trajectories:d.trajectories}))},null,2));console.log(md);
assert.ok(data.every(d=>d.accepted&&d.verified&&d.phases.length===3&&d.contrasts.length>0&&d.trajectories.length===16),'Distributed certification target not met');
