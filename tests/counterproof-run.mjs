import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {COUNTERPROOFS,buildCounterproof} from '../src/counterproof-families.mjs';
import {assessProgression} from '../src/strategic-progression.mjs';
import {configs,ablationAgent} from '../src/cognitive-ablation.mjs';
import {cognitiveAgent} from '../src/cognitive-agents.mjs';
import {recoverableAgent} from '../src/cognitive-recoverable.mjs';
import {mentalAgent} from '../src/cognitive-mental.mjs';
import {deductiveAgent} from '../src/cognitive-deductive.mjs';
import {permutations} from '../src/cognitive-calibration.mjs';
import {simulateGame} from '../src/gameplay-simulator.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
const kind=process.argv[2],h=Number(process.argv[3]),p=buildCounterproof(kind);
assert.ok(p.ok,kind);assert.ok(Number.isInteger(h)&&h>=0&&h<=5);
const rows=[],start=performance.now(),architectures=['original','recoverable','mental','deductive',5,6,10,20,63];
for(const perm of permutations([0,1,2,3]))for(const a of architectures){
 const policy=typeof a==='number'?ablationAgent(h,configs()[a]):a==='original'?cognitiveAgent('h'+h):a==='recoverable'?recoverableAgent(h):a==='mental'?mentalAgent(h):deductiveAgent(h);
 const t=performance.now(),r=simulateGame(p.model,perm.map(i=>p.stacks[i]),policy,{activeSlots:4,maxActions:1500,cacheEnabled:true});
 const {history,...metrics}=r;rows.push({kind,h,perm,architecture:a,...metrics,stats:policy.stats(),ms:performance.now()-t});
}
assert.equal(rows.length,216);
const analysis=h===0?assessProgression(p,{activeSlots:4,maxNodes:50000}):null;
const summary=Object.fromEntries(architectures.map(a=>{const x=rows.filter(r=>r.architecture===a);return [a,{wins:x.filter(r=>r.status==='won').length,blocked:x.filter(r=>r.status==='blocked').length,other:x.filter(r=>!['won','blocked'].includes(r.status)).length,ms:x.reduce((n,r)=>n+r.ms,0),nodes:x.reduce((n,r)=>n+(r.stats.nodes||0),0),rotations:x.reduce((n,r)=>n+r.rotations,0)}];}));
const result={kind,h,elapsedMs:performance.now()-start,analysis,summary,rows};
mkdirSync('counterproof-results',{recursive:true});writeFileSync('counterproof-results/'+kind+'-'+h+'.json',JSON.stringify(result,null,2));console.log(JSON.stringify({kind,h,analysis,summary}));
