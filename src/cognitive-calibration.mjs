// Synthetic, fully specified selection-only calibration. Not voxel gameplay.
// A delayed gate frees occupied slots; all rules are observable.
export function control(depth){
 if(!Number.isInteger(depth)||depth<0||depth>5)throw Error('depth');
 const nodes={start:{moves:[{id:'bait',reward:5,to:'trap0'},{id:'safe',reward:0,to:depth===0?'win':'safe1'}]},win:{terminal:'won'},loss:{terminal:'blocked'}};
 for(let i=0;i<depth;i++)nodes['trap'+i]={moves:[{id:'advance',reward:0,to:i===depth-1?'loss':'trap'+(i+1)}]};
 if(depth===0)nodes.trap0=nodes.loss;
 for(let i=1;i<=depth;i++)nodes['safe'+i]={moves:[{id:'advance',reward:0,to:i===depth?'win':'safe'+(i+1)}]};
 return {depth,nodes,start:'start'};
}
export function oracle(g,id=g.start){
 const n=g.nodes[id];if(n.terminal)return {win:n.terminal==='won',distance:0};
 const r=n.moves.map(m=>oracle(g,m.to)),w=r.filter(x=>x.win);
 return {win:w.length>0,distance:1+(w.length?Math.min(...w.map(x=>x.distance)):Math.max(...r.map(x=>x.distance)))};
}
export function evaluateControl(g,h,{reverse=false,legacy=false}={}){
 let nodes=0;
 function score(id,d){nodes++;const n=g.nodes[id];if(n.terminal)return n.terminal==='won'?(legacy?8:100):(legacy?-25:-100);if(d===0)return 0;return Math.max(...n.moves.map(m=>m.reward+.9*score(m.to,d-1)));}
 const moves=g.nodes[g.start].moves.slice();if(reverse)moves.reverse();
 const candidates=moves.map(m=>({id:m.id,score:m.reward+.9*score(m.to,h),win:oracle(g,m.to).win})).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
 return {choice:candidates[0].id,win:candidates[0].win,nodes,candidates};
}
export function permutations(a){if(a.length===0)return [[]];return a.flatMap((x,i)=>permutations(a.filter((_,j)=>j!==i)).map(p=>[x,...p]));}
// Map physical pile indices back to semantic original indices.
export function permuteObservation(o,p){return {...o,stacks:p.map(i=>o.stacks[i]),legalStacks:p.flatMap((i,j)=>o.legalStacks.includes(i)?[j]:[])};}
export function auditPermutation(o,planner,h){
 const rows=permutations(o.stacks.map((_,i)=>i)).map(p=>{const r=planner(permuteObservation(o,p),{horizon:h});return {p,choice:p[r.choice],nodes:r.nodes,hits:r.hits,cut:r.cut};});
 return {h,rows,distinct:[...new Set(rows.map(r=>r.choice))]};
}
