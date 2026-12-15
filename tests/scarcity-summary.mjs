import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const data=[1,2,3].map(s=>JSON.parse(readFileSync('inputs/scarcity-seed-'+s+'/seed-'+s+'.json','utf8')));
const groups=['original','matched','risk','scarcity','scarcity-matched'].flatMap(variant=>['early','middle','late'].map(phase=>{
 const g=data.flatMap(d=>d.groups).filter(x=>x.variant===variant&&x.phase===phase),sum=k=>g.reduce((n,x)=>n+x[k],0),risky=sum('risky'),recoverable=sum('recoverable');return {variant,phase,states:sum('states'),critical:sum('critical'),strategic:sum('strategicCandidates'),contrast:sum('strategicContrasts'),risky,recoverable,recovery:risky?recoverable/risky:null};
}));
const md=['# GP-13.8.4.4.1','| Variant | Phase | States | Critical | Strategic | Contrast | Risk | Recovery |','|---|---|---:|---:|---:|---:|---:|---:|',...groups.map(g=>'| '+[g.variant,g.phase,g.states,g.critical,g.strategic,g.contrast,g.risky,g.recovery===null?'—':(100*g.recovery).toFixed(1)+'%'].join(' | ')+' |')].join('\n');
mkdirSync('summary',{recursive:true});writeFileSync('summary/report.md',md);writeFileSync('summary/results.json',JSON.stringify({groups,trajectories:data.flatMap(d=>d.trajectories)}));console.log(md);assert.equal(data.flatMap(d=>d.trajectories).length,60);
