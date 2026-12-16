import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeGraph,buildStateGraph,minimumSlots,dependencyGraph} from '../src/strategic-metrics.mjs';
import {p02Fixture} from '../src/micro-p02.mjs';
import {createSimulator} from '../src/gameplay-simulator.mjs';
test('diamond: convergent paths, mandatory shared node, exact probability',()=>{const nodes=[0,1,2,3,4,5].map(id=>({id,selected:id===0?0:id===1||id===2||id===5?1:id===3?2:3,remaining:6-id,status:id===4?'won':'playing',classification:id===5?'irreversible':'recoverable'}));const edges=[[0,1],[0,2],[0,5],[1,3],[2,3],[3,4]].map(([from,to])=>({from,to}));const r=analyzeGraph({nodes,edges,root:0,omitted:0,complete:true});assert.deepEqual(r.dominators,[3]);assert.deepEqual(r.winProbabilityBounds,[2/3,2/3]);assert.equal(r.convergentStates,1);assert.deepEqual(r.critical,[0]);});
test('cut edge is not a defeat; probability interval is conservative',()=>{const nodes=[{id:0,selected:0,remaining:1,status:'playing',classification:'unknown'}];const r=analyzeGraph({nodes,edges:[{from:0,to:null}],root:0,omitted:1,complete:false});assert.deepEqual(r.winProbabilityBounds,[0,1]);assert.equal(r.counts.irreversible,0);});
test('real graph respects state budget and retains omitted edges',()=>{const g=buildStateGraph(p02Fixture(),{maxStates:1,maxProofNodes:1});assert.equal(g.nodes.length,1);assert.ok(g.omitted>0);assert.equal(g.complete,false);});
test('dependencies explicitly diagnostic',()=>{const p=p02Fixture(),s=createSimulator(p.model,p.stacks,{activeSlots:4});const r=dependencyGraph(s.snapshot());assert.ok(r.edges.length);assert.match(r.scope,/not mandatory/);});
