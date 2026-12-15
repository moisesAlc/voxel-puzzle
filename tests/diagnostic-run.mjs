import {mkdirSync,writeFileSync} from 'node:fs';
import {p02Fixture,constructP02Win,verifyP02Win} from '../src/micro-p02.mjs';
import {auditRun} from '../src/cognitive-diagnostic.mjs';
const group=process.argv[2],p=p02Fixture(),rows=[];
const start=Date.now();
if(group==='reference'){const c=constructP02Win(p);if(!verifyP02Win(p,c))throw Error('invalid certificate');rows.push(auditRun(p,{version:'reference',certificate:c}));}
else {if(!['original','recoverable','mental'].includes(group))throw Error('group');for(let h=0;h<=5;h++)for(const perm of [[0,1,2,3],[1,0,2,3]])rows.push(auditRun(p,{version:group,h,perm}));}
const summary=rows.map(r=>({version:r.version,h:r.h,perm:r.perm,status:r.metrics.status,firstProven:r.firstProven,firstProvenAction:r.firstProvenAction,choices:r.decisions.map(d=>({selection:d.selection,semanticPile:d.semanticPile,remaining:d.observation.remaining,alternatives:d.alternatives.map(a=>({pile:a.semanticPile,status:a.proof.status,nodes:a.proof.nodes})),scores:d.trace?.plan?.candidates.map(c=>({pile:r.perm[c.i],score:c.score,scenarios:c.scenarios})),hiddenCollectors:d.evidence.hiddenCollectors.map(q=>q.length),worlds:d.evidence.worlds}))}));
mkdirSync('diagnostic-results',{recursive:true});writeFileSync('diagnostic-results/'+group+'.json',JSON.stringify({group,elapsedMs:Date.now()-start,rows,summary},null,2));console.log(JSON.stringify({group,elapsedMs:Date.now()-start,summary}));
