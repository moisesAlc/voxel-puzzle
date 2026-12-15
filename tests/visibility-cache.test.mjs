import test from 'node:test';
import assert from 'node:assert/strict';
import {createVoxelGrid,createView} from '../src/voxel-visibility.mjs';
import {createVisibilityCache} from '../src/visibility-cache.mjs';
import {nextSpatialVoxel} from '../src/spatial-solvability.mjs';
import {spatialCollectionStep} from '../src/spatial-collection.mjs';
import {rotationHint} from '../src/spatial-progress.mjs';
const view=(z=8,aspect=1)=>createView({position:[0,0,z],target:[0,0,0],aspect});
const grid=()=>createVoxelGrid([[0,0,1,0],[0,0,0,1]]);
test('cache reuses positive and negative results without additional DDA',()=>{
 const g=grid(),c=createVisibilityCache();
 assert.equal(c.next(g,0,view()).c,0);assert.equal(c.next(g,1,view()),null);
 const before=c.stats();assert.ok(before.ddaQueries>0);
 assert.equal(c.next(g,0,view()).c,0);assert.equal(c.next(g,1,view()),null);
 assert.equal(c.stats().ddaQueries,before.ddaQueries);assert.equal(c.stats().hits,2);
});
test('camera motion, aspect and threshold produce separate queries',()=>{
 const g=grid(),c=createVisibilityCache();
 assert.equal(c.next(g,1,view()),null);assert.equal(c.next(g,1,view(-8)).c,1);
 c.next(g,1,view(-8,.5));c.next(g,1,view(-8,.5),9);
 assert.equal(c.stats().misses,4);
});
test('removal invalidates occluded candidates',()=>{
 const g=grid(),c=createVisibilityCache();assert.equal(c.next(g,1,view()),null);
 g.delete('0,0,1');assert.equal(c.next(g,1,view(),3,1).c,1);
 assert.equal(c.stats().invalidations,1);
});
test('same-size replacement and new grid invalidate cache',()=>{
 const g=grid(),c=createVisibilityCache();c.next(g,1,view());
 g.delete('0,0,1');g.set('1,0,0',{x:1,y:0,z:0,c:0});
 assert.equal(c.next(g,1,view(),3,1).c,1);
 assert.equal(c.next(grid(),1,view(),3,1),null);
 c.invalidate();assert.equal(c.stats().cachedViews,0);
});
test('bounded camera LRU and exact small movement',()=>{
 const g=grid(),c=createVisibilityCache({maxViews:2});
 for(const z of [8,8.000001,9])c.next(g,1,view(z));
 assert.equal(c.stats().cachedViews,2);assert.equal(c.stats().evictions,1);
 c.next(g,1,view(8));assert.equal(c.stats().misses,4);
});
test('cached collection matches uncached across removals and concurrent slots',()=>{
 const g=grid(),s=[{c:0,n:1},{c:1,n:1},null,null,null];
 const a=spatialCollectionStep(g,s,view()),b=spatialCollectionStep(g,s,view(),{cache:null});
 assert.deepEqual(a,b);assert.equal(a.launches.length,2);
});
test('cached hints match uncached hints',()=>{
 const g=grid(),s=[{c:1,n:1},null,null,null,null],t=[[{c:0,n:1}],[],[],[]],cams=[{position:[0,0,-8],target:[0,0,0]}];
 assert.deepEqual(rotationHint(g,s,t,view(),cams),rotationHint(g,s,t,view(),cams,{cache:null}));
});
test('cached results match baseline over changing geometry and views',()=>{
 const g=createVoxelGrid(Array.from({length:27},(_,i)=>[i%3,Math.floor(i/3)%3,Math.floor(i/9),i%3]));
 const c=createVisibilityCache();let revision=0;
 for(let k=0;k<12;k++){
  for(const v of [view(),view(-8),view(9,.7)])for(let color=0;color<3;color++)assert.deepEqual(c.next(g,color,v,3,revision),nextSpatialVoxel(g,color,v));
  g.delete(g.keys().next().value);revision++;
 }
});
