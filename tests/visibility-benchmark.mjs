import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {createVoxelGrid,createView,voxelVisibility} from '../src/voxel-visibility.mjs';
import {createVisibilityCache} from '../src/visibility-cache.mjs';
import {orbitCameras} from '../src/spatial-solvability.mjs';
const model=JSON.parse(readFileSync(new URL('../models/heart.json',import.meta.url),'utf8'));
const g=createVoxelGrid(model.voxels),views=orbitCameras(model,{aspect:.8}).slice(0,4).map(createView);
const colors=[...new Set([...g.values()].map(v=>v.c))];
const queries=Array.from({length:30},()=>views.flatMap(v=>colors.map(c=>[v,c]))).flat();
function baseline(){let rays=0;const start=performance.now();const results=queries.map(([v,c])=>{for(const x of g.values())if(x.c===c&&voxelVisibility(g,x,v,{earlyExit:true,onRay:()=>rays++}).visible)return x;return null;});return {results,rays,ms:performance.now()-start};}
function cached(){const cache=createVisibilityCache();const start=performance.now();const results=queries.map(([v,c])=>cache.next(g,c,v));return {results,rays:cache.stats().ddaQueries,ms:performance.now()-start,stats:cache.stats()};}
baseline();cached();const a=baseline(),b=cached();assert.deepEqual(a.results,b.results);assert.ok(b.rays<a.rays);assert.ok(b.stats.hits>0);
console.log(JSON.stringify({model:'heart',voxels:g.size,queries:queries.length,baselineMs:a.ms,cachedMs:b.ms,baselineDDA:a.rays,cachedDDA:b.rays,reductionPct:100*(1-b.rays/a.rays),cache:b.stats},null,2));
