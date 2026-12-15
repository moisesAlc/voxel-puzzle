import test from 'node:test';
import assert from 'node:assert/strict';
import {createVoxelGrid,createView} from '../src/voxel-visibility.mjs';
import {assessProgress,rotationHint,PROGRESS as P} from '../src/spatial-progress.mjs';
const spec=z=>({position:[0,0,z],target:[0,0,0]});
const view=z=>createView(spec(z));
const slots=(...s)=>[...s,...Array(5-s.length).fill(null)];
const stacks=(...s)=>[...s,...Array.from({length:4-s.length},()=>[])];
const q=(c,n=1)=>({c,n});
function shell(){
 const a=[];for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)a.push([x,y,z,x===0&&y===0&&z===0?1:0]);return a;
}
test('full slots with rear exposed voxels must not lose',()=>{
 const g=createVoxelGrid([[0,0,1,0],...Array.from({length:5},(_,i)=>[0,0,-i,1])]);
 const s=slots(...Array.from({length:5},()=>q(1))),t=stacks([q(0)]);
 const r=assessProgress(g,s,t,view(8));assert.equal(r.status,P.ROTATE);assert.equal(r.defeat,false);
 const h=rotationHint(g,s,t,view(8),[spec(-8)]);assert.equal(h.kind,'rotate');assert.equal(h.cameraIndex,0);
 assert.equal(h.color,1);
});
test('full slots with no exposed active color are a proven deadlock',()=>{
 const a=[];for(let x=-2;x<=2;x++)for(let y=-2;y<=2;y++)for(let z=-2;z<=2;z++)a.push([x,y,z,Math.abs(x)<=1&&y===0&&Math.abs(z)<=1&&!(x===0&&z===0)?1:0]);
 // Eight interior voxels, all active; all 117 outer/other voxels queued.
 const r=assessProgress(createVoxelGrid(a),slots(q(1,2),q(1,2),q(1,2),q(1),q(1)),stacks(Array.from({length:5},()=>q(0,20)).concat(q(0,17))),view(8));
 assert.equal(r.status,P.BLOCKED);assert.equal(r.defeat,true);
});
test('pending flights prevent defeat and premature victory',()=>{
 const g=createVoxelGrid([]),s=slots({c:0,n:0,pending:1});
 assert.equal(assessProgress(g,s,stacks(),view(8)).status,P.IN_FLIGHT);
 assert.equal(assessProgress(g,slots(),stacks(),view(8)).status,P.WON);
});
test('free slot and available top prevent defeat',()=>{
 const g=createVoxelGrid(shell()),s=slots(q(1)),t=stacks([q(0,20),q(0,6)]);
 assert.equal(assessProgress(g,s,t,view(8)).status,P.SELECT);
 const h=rotationHint(g,s,t,view(8),[]);assert.equal(h.kind,'select');assert.equal(h.stack,0);
});
test('sealed cavity with exposed faces stays unproven after finite search',()=>{
 const a=[];for(let x=-2;x<=2;x++)for(let y=-2;y<=2;y++)for(let z=-2;z<=2;z++)if(Math.max(Math.abs(x),Math.abs(y),Math.abs(z))===2||(x===0&&y===0&&z===0))a.push([x,y,z,x===0&&y===0&&z===0?1:0]);
 const g=createVoxelGrid(a),s=slots(q(1)),t=stacks([q(0,20),q(0,20),q(0,20),q(0,20),q(0,18)]);
 const h=rotationHint(g,s,t,view(8),[spec(-8)],{maxViews:0});
 assert.equal(h.kind,'select'); // outer shell is a legal alternative
 assert.equal(assessProgress(g,s,t,view(8)).defeat,false);
});
test('bounded hint search does not declare defeat',()=>{
 const g=createVoxelGrid([[0,0,1,0],[0,0,0,1]]),s=slots(q(1)),t=stacks([q(0)]);
 const h=rotationHint(g,s,t,view(8),[spec(-8)],{maxViews:0});
 assert.equal(h.kind,'select');assert.equal(h.checked,0);
 const h2=rotationHint(g,s,t,view(8),[spec(-8)]);
 assert.equal(h2.kind,'rotate');assert.equal(h2.color,1);
});
test('nearest verified camera wins; hints preserve state',()=>{
 const g=createVoxelGrid([[0,0,1,0],[0,0,0,1]]),s=slots(q(1)),t=stacks([q(0)]);
 const before=JSON.stringify([[...g],s,t]);
 const h=rotationHint(g,s,t,view(8),[spec(-8),{position:[8,0,0],target:[0,0,0]}]);
 assert.equal(h.kind,'rotate');assert.equal(h.cameraIndex,1);assert.equal(h.angleDegrees,90);
 assert.equal(JSON.stringify([[...g],s,t]),before);
});
test('visible collection and invalid capacities distinguished',()=>{
 const g=createVoxelGrid([[0,0,0,0]]);
 assert.equal(assessProgress(g,slots(q(0)),stacks(),view(8)).status,P.COLLECTING);
 assert.equal(assessProgress(g,slots(q(0,2)),stacks(),view(8)).status,P.INVALID);
 assert.equal(assessProgress(g,slots(q(0,2)),stacks(),view(8)).defeat,false);
});
test('full slots with no matching sampled view remain unproven',()=>{
 const g=createVoxelGrid([[0,0,1,0],...Array.from({length:5},(_,i)=>[0,0,-i,1])]);
 const s=slots(...Array.from({length:5},()=>q(1))),t=stacks([q(0)]);
 const h=rotationHint(g,s,t,view(8),[spec(-8)],{maxViews:0});
 assert.equal(h.kind,'unproven');assert.equal(h.checked,0);
 assert.equal(assessProgress(g,s,t,view(8)).defeat,false);
});
