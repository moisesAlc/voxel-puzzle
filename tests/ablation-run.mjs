import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {mkdirSync,writeFileSync} from 'node:fs';
import {configs,ablationAgent} from '../src/cognitive-ablation.mjs';
import {permutations} from '../src/cognitive-calibration.mjs';
import {p02Fixture} from '../src/micro-p02.mjs';
import {simulateGame} from '../src/gameplay-simulator.mjs';
import {cognitiveAgent} from '../src/cognitive-agents.mjs';
import {recoverableAgent} from '../src/cognitive-recoverable.mjs';
import {mentalAgent} from '../src/cognitive-mental.mjs';
import {deductiveAgent} from '../src/cognitive-deductive.mjs';
const shard=Number(process.argv[2]),h=Number(process.argv[3]),rows=[],p=p02Fixture(),start=performance.now();
assert.ok(Number.isInteger(shard)&&shard>=0&&shard<8&&Number.isInteger(h)&&h>=0&&h<6);
for(const c of configs().filter(c=>c.mask%8===shard))for(const perm of permutations([0,1,2,3])){
 const t=performance.now(),policy=ablationAgent(h,c),r=simulateGame(p.model,perm.map(i=>p.stacks[i]),policy,{activeSlots:4,maxActions:1500,cacheEnabled:true});
 rows.push({mask:c.mask,h,perm,status:r.status,actions:r.actions,rotations:r.rotations,stats:policy.stats(),ms:performance.now()-t});
}
// Actual historical policies as anchors in shard 0, same configs.
if(shard===0)for(const perm of permutations([0,1,2,3]))for(const [name,f] of [['original',()=>cognitiveAgent('h'+h)],['recoverable',()=>recoverableAgent(h)],['mental',()=>mentalAgent(h)],['deductive',()=>deductiveAgent(h)]]){
 const t=performance.now(),policy=f(),r=simulateGame(p.model,perm.map(i=>p.stacks[i]),policy,{activeSlots:4,maxActions:1500,cacheEnabled:true});
 rows.push({control:name,h,perm,status:r.status,actions:r.actions,rotations:r.rotations,stats:policy.stats(),ms:performance.now()-t});
}
const summary={};for(const r of rows){const k=r.control??r.mask,x=summary[k]??={n:0,wins:0,blocked:0,other:0,ms:0,nodes:0,rotations:0,cuts:0};x.n++;x.wins+=Number(r.status==='won');x.blocked+=Number(r.status==='blocked');x.other+=Number(!['won','blocked'].includes(r.status));x.ms+=r.ms;x.nodes+=r.stats.nodes;x.rotations+=r.rotations;x.cuts+=r.stats.cuts;}
mkdirSync('ablation-results',{recursive:true});writeFileSync('ablation-results/'+shard+'-'+h+'.json',JSON.stringify({shard,h,elapsedMs:performance.now()-start,rows,summary}));console.log(JSON.stringify({shard,h,summary}));
