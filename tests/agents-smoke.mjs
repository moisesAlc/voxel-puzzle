// Preliminary smoke simulations. Not a statistical difficulty benchmark.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {generateStrategicPuzzle} from '../src/strategic-cube.mjs';
import {validateSpatialLevel} from '../src/spatial-solvability.mjs';
import {runAgent} from '../src/gameplay-agents.mjs';
const heart=JSON.parse(readFileSync(new URL('../models/heart.json',import.meta.url),'utf8'));
const cube=generateStrategicPuzzle();
const hp=validateSpatialLevel(heart,{seed:1,aspect:.8,maxChecks:5000});
assert.ok(hp.ok);assert.ok(cube.ok);
for(const [id,model,proof] of [['heart',heart,hp],['strategic-cube',cube.model,cube]]){
 for(const kind of ['random','greedy','strategic','reference']){
  const {history,...r}=runAgent(kind,model,proof.stacks,{seed:1,cameras:proof.certificate.cameras,minSamples:proof.certificate.minSamples,maxActions:3000,...(kind==='reference'?{certificate:proof.certificate}:{})});
  assert.notEqual(r.status,'invalid');assert.equal(r.policyError,undefined);
  if(kind==='reference')assert.equal(r.status,'won');
  console.log('GP-13.6 '+id+' '+JSON.stringify(r));
 }
}
