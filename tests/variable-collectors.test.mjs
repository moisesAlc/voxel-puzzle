import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {generateVariableQueue,validateQueue,PROFILES} from '../src/variable-collectors.mjs';
const dir=new URL('../models/',import.meta.url);
for(const file of readdirSync(dir).filter(x=>x.endsWith('.json'))){
  const model=JSON.parse(readFileSync(new URL(file,dir),'utf8'));
  test(file+' — all profiles and 8 seeds',()=>{
    const before=JSON.stringify(model);
    for(const profile of Object.keys(PROFILES))for(let seed=0;seed<8;seed++){
      const queue=generateVariableQueue(model,{profile,seed});
      const result=validateQueue(model,queue);
      assert.equal(result.ok,true,JSON.stringify({profile,seed,result}));
      assert.equal(result.collected,model.voxels.length);
      assert.deepEqual(queue,generateVariableQueue(model,{profile,seed}));
    }
    assert.equal(JSON.stringify(model),before);
  });
}
const line={colors:['red'],voxels:Array.from({length:137},(_,x)=>[x,0,0,0])};
test('residual capacity, variety and exact totals',()=>{
  const q=generateVariableQueue(line,{seed:42});
  assert.equal(q.reduce((s,x)=>s+x.n,0),137);
  assert.ok(new Set(q.map(x=>x.n)).size>1);
  assert.equal(validateQueue(line,q).ok,true);
});
test('reject invalid capacity and wrong color totals',()=>{
  assert.equal(validateQueue(line,[{c:0,n:0}]).ok,false);
  assert.equal(validateQueue(line,[{c:0,n:21}]).ok,false);
  assert.equal(validateQueue(line,[{c:1,n:5}]).ok,false);
  assert.equal(validateQueue(line,[{c:0,n:5}]).ok,false);
});
test('reject capacity-balanced but blocked sequence',()=>{
  const model={colors:['shell','core'],voxels:[]};
  for(let x=0;x<3;x++)for(let y=0;y<3;y++)for(let z=0;z<3;z++)model.voxels.push([x,y,z,x===1&&y===1&&z===1?1:0]);
  assert.equal(validateQueue(model,[{c:1,n:1},{c:0,n:20},{c:0,n:6}]).reason,'Collector blocked');
  assert.equal(validateQueue(model,generateVariableQueue(model)).ok,true);
});
test('reject invalid inputs',()=>{
  assert.throws(()=>generateVariableQueue(line,{profile:'unknown'}));
  assert.throws(()=>generateVariableQueue(line,{seed:-1}));
  assert.throws(()=>generateVariableQueue({colors:['x'],voxels:[[0,0,0,0],[0,0,0,0]]}));
});
