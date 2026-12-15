// GP-11: standalone four-stack mechanics. Index 0 is the selectable top.
import {generateVariableQueue,validateQueue} from './variable-collectors.mjs';
export const STACK_COUNT=4;
// Legacy reference width remains five for reproducible historical benchmarks.
export const SLOT_COUNT=5;
export const DEFAULT_ACTIVE_SLOTS=4;
export const MAX_ACTIVE_SLOTS=6;
export const validSlotCount=n=>Number.isInteger(n)&&n>=2&&n<=MAX_ACTIVE_SLOTS;
export const VISIBLE_DEPTH=3;
const validCollector=q=>q&&Number.isSafeInteger(q.c)&&q.c>=0&&Number.isSafeInteger(q.n)&&q.n>=1&&q.n<=20;
function validStacks(stacks){return Array.isArray(stacks)&&stacks.length===STACK_COUNT&&stacks.every(s=>Array.isArray(s)&&s.every(validCollector));}
function rng(seed){
  if(!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff)throw Error('Invalid seed');
  let state=(seed^0x9e3779b9)>>>0;
  return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
}
// Shuffle each block of four assignments. Length imbalance is at most one;
// each stack retains the relative order of the known solution.
export function distributeQueue(queue,seed=1){
  if(!Array.isArray(queue)||!queue.every(validCollector))throw Error('Invalid queue');
  const random=rng(seed),stacks=Array.from({length:STACK_COUNT},()=>[]),solution=[];
  for(let offset=0;offset<queue.length;offset+=STACK_COUNT){
    const order=[0,1,2,3];
    for(let j=order.length-1;j>0;j--){const k=Math.floor(random()*(j+1));[order[j],order[k]]=[order[k],order[j]];}
    for(let j=0;j<Math.min(STACK_COUNT,queue.length-offset);j++){
      const i=order[j];stacks[i].push({...queue[offset+j]});solution.push(i);
    }
  }
  return {stacks,solution};
}
export function generateStacks(model,{profile='normal',seed=1}={}){
  return distributeQueue(generateVariableQueue(model,{profile,seed}),seed);
}
// Pure immutable operation: only the chosen stack advances.
export function selectTop(stacks,slots,index){
  if(!validStacks(stacks)||!Array.isArray(slots)||!validSlotCount(slots.length)||!slots.every(q=>q===null||validCollector(q)))throw Error('Invalid state');
  if(!Number.isInteger(index)||index<0||index>=STACK_COUNT)return {ok:false,reason:'Invalid stack'};
  const free=slots.indexOf(null);
  if(free<0)return {ok:false,reason:'No free slot'};
  if(!stacks[index].length)return {ok:false,reason:'Empty stack'};
  const collector={...stacks[index][0]},nextSlots=slots.slice();
  nextSlots[free]=collector;
  return {ok:true,stacks:stacks.map((s,i)=>i===index?s.slice(1):s.slice()),slots:nextSlots,slot:free,collector};
}
export function visibleStacks(stacks){
  if(!validStacks(stacks))throw Error('Invalid stacks');
  return stacks.map(s=>s.slice(0,VISIBLE_DEPTH).map(q=>({...q})));
}
// Verify the witness by actually taking stack tops into a free slot, then
// replaying the extracted collector sequence with the independent voxel validator.
// The replay drains one collector before the next; it proves a legal strategy
// using at most one of the five slots, not universal solvability of all choices.
export function validateStacks(model,stacks,solution){
  if(!validStacks(stacks)||!Array.isArray(solution))return {ok:false,reason:'Invalid stacks or solution'};
  let current=stacks.map(s=>s.slice()),slots=Array(SLOT_COUNT).fill(null);
  const queue=[],total=current.reduce((n,s)=>n+s.length,0);
  if(solution.length!==total)return {ok:false,reason:'Solution length mismatch'};
  for(let step=0;step<solution.length;step++){
    const result=selectTop(current,slots,solution[step]);
    if(!result.ok)return {ok:false,reason:result.reason,step};
    current=result.stacks;slots=result.slots;queue.push(result.collector);
    // This release is justified only if the subsequent voxel replay succeeds.
    slots[result.slot]=null;
  }
  if(current.some(s=>s.length))return {ok:false,reason:'Unconsumed collectors'};
  const result=validateQueue(model,queue);
  return {...result,stackCount:STACK_COUNT};
}
