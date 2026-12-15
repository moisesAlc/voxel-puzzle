import {mkdirSync,writeFileSync} from 'node:fs';
import {generateStrategicPuzzle} from '../src/strategic-cube.mjs';
import {generateRiskStacks} from '../src/risk-stacks.mjs';
import {makeSnapshot,branchSnapshot} from '../src/critical-decisions.mjs';
import {compareBlockSearch,verifyBlockWitness} from '../src/risk-search.mjs';
const rows=[],cases=[],seeds=[1,2,3];
for(const seed of seeds){
 const b=generateStrategicPuzzle({modelSeed:seed,collectorSeed:seed});if(!b.ok)throw Error(b.reason);
 const p=generateRiskStacks(b.model,b,{seed});if(!p.ok)throw Error(p.reason);
 for(const [variant,q] of [['original',b],['matched',p.matched],['risk',p]])for(const activeSlots of [2,3,5]){
  const snapshot=makeSnapshot(b.model,q.stacks,{activeSlots,cameras:q.certificate.cameras,minSamples:q.certificate.minSamples,maxActions:10000});
  // No known trap actions, safe pile labels or certificate passed to search.
  const root=compareBlockSearch(snapshot);
  // Also reproduce original GP-13.8.4 first-selection branch protocol.
  const branches=snapshot.stacks.flatMap((s,stack)=>s.length?[{stack,...compareBlockSearch(branchSnapshot(snapshot,{type:'select',stack}),{maxDepth:5})}]:[]);
  rows.push({seed,variant,activeSlots,root,branches});
  if(variant==='risk'){
   const known=p.consequences.find(c=>c.activeSlots===activeSlots);
   if(!known||!verifyBlockWitness(snapshot,known.losingActions))throw Error('Known proof failed');
   cases.push({seed,activeSlots,knownVerified:true,bfs:root.bfs.found,fixed:root.fixed.found,adaptive:root.adaptive.found,branchBfs:branches.some(b=>b.bfs.found),branchFixed:branches.some(b=>b.fixed.found),branchAdaptive:branches.some(b=>b.adaptive.found)});
  }
 }
}
const methods=['bfs','fixed','adaptive'];
const groups=['original','matched','risk'].flatMap(variant=>[2,3,5].flatMap(activeSlots=>methods.map(method=>{
 const rs=rows.filter(r=>r.variant===variant&&r.activeSlots===activeSlots),roots=rs.map(r=>r.root[method]),branches=rs.flatMap(r=>r.branches.map(b=>b[method]));
 const sum=(a,k)=>a.reduce((n,r)=>n+(r[k]||0),0);
 return {variant,activeSlots,method,rootN:roots.length,rootFound:roots.filter(r=>r.found).length,branchN:branches.length,branchFound:branches.filter(r=>r.found).length,nodes:sum(roots.concat(branches),'nodes'),elapsedMs:sum(roots.concat(branches),'elapsedMs'),duplicates:method==='bfs'?null:sum(roots.concat(branches),'duplicates'),extensions:method==='bfs'?null:sum(roots.concat(branches),'extensions'),replaySteps:method==='bfs'?null:sum(roots.concat(branches),'replaySteps')};
})));
const f=x=>x==null?'—':x;
const md=['# GP-13.8.4.1 — Risk search validation','','Known cases: '+cases.length+' | BFS: '+cases.filter(c=>c.bfs).length+' | DFS fixed: '+cases.filter(c=>c.fixed).length+' | DFS adaptive: '+cases.filter(c=>c.adaptive).length,'','| Variant | Slots | Method | Root found/n | Branch found/n | Nodes | CPU wall ms | Duplicates | Extensions | Replay steps |','|---|---:|---|---|---|---:|---:|---:|---:|---:|',...groups.map(g=>'| '+[g.variant,g.activeSlots,g.method,g.rootFound+'/'+g.rootN,g.branchFound+'/'+g.branchN,g.nodes,g.elapsedMs.toFixed(2),f(g.duplicates),f(g.extensions),f(g.replaySteps)].join(' | ')+' |'),'','## Known cases',...cases.map(c=>JSON.stringify(c)),'','Selection-only search; same depth 5, fixed 24 nodes, adaptive up to 256. Wall times are measured sequentially, include replay, exclude independent final witness verification. Controls are not certified universally safe; any actual terminal block is valid. Coverage is detection of known fixtures, not general recall. No block found means inconclusive.'].join('\n');
mkdirSync('risk-search-results',{recursive:true});writeFileSync('risk-search-results/results.json',JSON.stringify({rows,cases,groups},null,2));writeFileSync('risk-search-results/report.md',md);console.log(md);
if(cases.length!==9||cases.some(c=>!c.adaptive||!c.branchAdaptive))throw Error('Known trap detection gate failed');
