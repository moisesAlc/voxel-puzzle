import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {PROFILES,generateVariableQueue} from '../src/variable-collectors.mjs';
import {generateStacks,distributeQueue,selectTop,visibleStacks,validateStacks} from '../src/four-stacks.mjs';
const dir=new URL('../models/',import.meta.url);
for(const file of readdirSync(dir).filter(x=>x.endsWith('.json'))){
  const model=JSON.parse(readFileSync(new URL(file,dir),'utf8'));
  test(file+' — four stacks, all profiles and 8 seeds',()=>{
    const before=JSON.stringify(model);
    for(const profile of Object.keys(PROFILES))for(let seed=0;seed<8;seed++){
      const config={profile,seed},reference=generateVariableQueue(model,config);
      const generated=generateStacks(model,config),{stacks,solution}=generated;
      assert.deepEqual(generated,generateStacks(model,config));
      assert.equal(stacks.length,4);
      const lengths=stacks.map(s=>s.length);
      assert.ok(Math.max(...lengths)-Math.min(...lengths)<=1);
      const copy=stacks.map(s=>s.slice());
      assert.deepEqual(solution.map(i=>copy[i].shift()),reference);
      assert.ok(copy.every(s=>!s.length));
      const saved=JSON.stringify(generated);
      const result=validateStacks(model,stacks,solution);
      assert.equal(result.ok,true,JSON.stringify({profile,seed,result}));
      assert.equal(result.collected,model.voxels.length);
      assert.equal(result.collectors,reference.length);
      assert.equal(result.maxOccupiedSlots,1);
      assert.equal(JSON.stringify(generated),saved);
    }
    assert.equal(JSON.stringify(model),before);
  });
}
const q=Array.from({length:24},(_,i)=>({c:i,n:i%20+1}));
test('balanced distribution preserves identity and order, different seeds vary',()=>{
  const a=distributeQueue(q,1),b=distributeQueue(q,42);
  assert.notDeepEqual(a.solution,b.solution);
  assert.deepEqual(a.stacks.flat().sort((x,y)=>x.c-y.c),q);
  for(const stack of a.stacks)assert.deepEqual(stack.map(x=>x.c),stack.map(x=>x.c).sort((a,b)=>a-b));
});
test('top selection advances only one stack and fills first free slot',()=>{
  const {stacks}=distributeQueue(q),slots=[{c:0,n:1},null,null,null,null],before=JSON.stringify({stacks,slots});
  const result=selectTop(stacks,slots,2);
  assert.equal(result.ok,true);assert.equal(result.slot,1);
  assert.deepEqual(result.collector,stacks[2][0]);
  assert.deepEqual(result.stacks[2],stacks[2].slice(1));
  for(const i of [0,1,3])assert.deepEqual(result.stacks[i],stacks[i]);
  assert.equal(JSON.stringify({stacks,slots}),before);
});
test('empty stacks, full slots and invalid indices cannot be selected',()=>{
  const stacks=[[{c:0,n:1}],[],[],[]],empty=Array(5).fill(null);
  assert.equal(selectTop(stacks,empty,1).reason,'Empty stack');
  assert.equal(selectTop(stacks,Array(5).fill({c:0,n:1}),0).reason,'No free slot');
  for(const i of [-1,4,1.5])assert.equal(selectTop(stacks,empty,i).ok,false);
  assert.deepEqual(visibleStacks(distributeQueue(q).stacks).map(s=>s.length),[3,3,3,3]);
});
test('short queues preserve all collectors and allow empty stacks',()=>{
  for(let n=0;n<4;n++){
    const result=distributeQueue(q.slice(0,n));
    assert.equal(result.stacks.flat().length,n);
    assert.equal(result.stacks.filter(s=>!s.length).length,4-n);
  }
});
test('reject malformed queues, seeds, and states',()=>{
  for(const seed of [-1,4294967296,1.5])assert.throws(()=>distributeQueue(q,seed));
  assert.throws(()=>distributeQueue([{c:0,n:0}]));
  assert.throws(()=>selectTop([],Array(5).fill(null),0));
  assert.throws(()=>selectTop([[],[],[],[]],[],0));
});
test('reject invalid witness, capacity mismatch and blocked core',()=>{
  const model={colors:['shell','core'],voxels:[]};
  for(let x=0;x<3;x++)for(let y=0;y<3;y++)for(let z=0;z<3;z++)model.voxels.push([x,y,z,x===1&&y===1&&z===1?1:0]);
  const {stacks,solution}=generateStacks(model);
  assert.equal(validateStacks(model,stacks,solution.slice(1)).ok,false);
  assert.equal(validateStacks(model,stacks,Array(solution.length).fill(4)).ok,false);
  assert.equal(validateStacks(model,[[{c:0,n:1}],[],[],[]],[0]).reason,'Color capacity mismatch');
  assert.equal(validateStacks(model,[[{c:1,n:1}],[{c:0,n:20},{c:0,n:6}],[],[]],[0,1,1]).reason,'Collector blocked');
  assert.equal(validateStacks(model,stacks,solution).ok,true);
});
