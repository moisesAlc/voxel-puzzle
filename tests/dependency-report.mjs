import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {buildDependencyPuzzle} from '../src/dependency-cube.mjs';
import {generateStrategicPuzzle} from '../src/strategic-cube.mjs';
import {runAgent} from '../src/gameplay-agents.mjs';
import {exposureCounts} from '../src/dependency-cube.mjs';
const seed=Number(process.argv[2]);assert.ok([1,2,3].includes(seed));
const q=buildDependencyPuzzle({seed}),b=generateStrategicPuzzle({modelSeed:seed,collectorSeed:seed});assert.ok(q.ok,q.reason);assert.ok(b.ok,b.reason);
const rows=[];
for(const [variant,p] of [['original',b],['dependencies',q]])for(const kind of ['random','greedy','strategic','reference']){
 const r=runAgent(kind,p.model,p.stacks,{seed,certificate:p.certificate,cameras:p.certificate.cameras,minSamples:p.certificate.minSamples,activeSlots:5,maxActions:3000});
 rows.push({variant,kind,status:r.status,metrics:r.metrics??null});
}
const result={seed,exposure:{original:exposureCounts(b.model,b.certificate),dependencies:q.exposure},rows,events:q.exposureEvents.length,initialHidden:q.dependencies.hiddenColors.length,piles:q.metrics};mkdirSync('dependency-results',{recursive:true});writeFileSync('dependency-results/seed-'+seed+'.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));assert.ok(rows.filter(r=>r.kind==='reference').every(r=>r.status==='won'));
