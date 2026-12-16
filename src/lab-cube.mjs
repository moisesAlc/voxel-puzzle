import {COUNTERPROOFS,buildCounterproof} from './counterproof-families.mjs?v=gp13-cp1';
import {FAMILIES,buildFamily} from './strategic-families.mjs?v=gp13-families1';
import {DESCENDING,buildDescending} from './p02-progression.mjs?v=gp13-descending2';
import {PROGRESSION,buildProgression} from './strategic-progression.mjs?v=gp13-progression2';
import {buildP02} from './micro-p02.mjs';
import {buildMicroPuzzle} from './micro-puzzle.mjs';
import {buildDependencyPuzzle} from './dependency-cube.mjs';
// Browser-safe Lab catalog. Expensive offline analyzers are not imported.
import {generateStrategicPuzzle} from './strategic-cube.mjs';
import {generateRiskStacks} from './risk-stacks.mjs';
import {verifySpatialWitness} from './spatial-solvability.mjs';
export const LAB_GENERATORS=Object.freeze({original:'Original certificado',matched:'Controle equivalente',risk:'Risco inicial (experimental)',dependencies:'Dependências · Pilhas mistas',micro:'Micro P01 · Dilema',p02:'Micro P02 · Reserva',...Object.fromEntries(Object.entries(PROGRESSION).map(([k,v])=>[k,v.label])),...Object.fromEntries(Object.entries(DESCENDING).map(([k,v])=>[k,v.label])),...Object.fromEntries(Object.entries(FAMILIES).map(([k,v])=>[k,v.label])),...Object.fromEntries(Object.entries(COUNTERPROOFS).map(([k,v])=>[k,v.label]))});
export function validCubeConfig(c){return c?.model==='cube'&&c.mechanic==='spatial-stacks'&&c.profile==='normal'&&Object.hasOwn(LAB_GENERATORS,c.generator)&&Number.isSafeInteger(c.seed)&&c.seed>=0&&c.seed<=0xffffffff;}
export function cubeLabId(c){if(!validCubeConfig(c))throw Error('Configuração do cubo inválida');return 'cube:'+(c.generator==='dependencies'?'gp13-v2':'gp13-v1')+':'+c.generator+':'+c.seed;}
export function buildCubeLab(c,{aspect=.8}={}){
 if(!validCubeConfig(c))throw Error('Configuração do cubo inválida');
 if(Object.hasOwn(COUNTERPROOFS,c.generator)){const q=buildCounterproof(c.generator,{seed:c.seed,aspect,activeSlots:c.activeSlots??4});if(!q.ok)throw Error(q.reason);return {model:q.model,stacks:q.stacks,certificate:q.certificate,label:LAB_GENERATORS[c.generator]};}
 if(Object.hasOwn(FAMILIES,c.generator)){const q=buildFamily(c.generator,{seed:c.seed,aspect,activeSlots:c.activeSlots??4});if(!q.ok)throw Error(q.reason);return {model:q.model,stacks:q.stacks,certificate:q.certificate,label:LAB_GENERATORS[c.generator]};}
 if(Object.hasOwn(DESCENDING,c.generator)){const q=buildDescending(c.generator,{seed:c.seed,aspect,activeSlots:c.activeSlots??4});if(!q.ok)throw Error(q.reason);return {model:q.model,stacks:q.stacks,certificate:q.certificate,label:LAB_GENERATORS[c.generator]};}
 if(Object.hasOwn(PROGRESSION,c.generator)){const q=buildProgression(c.generator,{seed:c.seed,aspect,activeSlots:c.activeSlots??4});if(!q.ok)throw Error(q.reason);return {model:q.model,stacks:q.stacks,certificate:q.certificate,label:LAB_GENERATORS[c.generator]};}
 if(c.generator==='p02'){const q=buildP02({seed:c.seed,aspect,activeSlots:c.activeSlots??4});if(!q.ok)throw Error(q.reason);return {model:q.model,stacks:q.stacks,certificate:q.certificate,label:LAB_GENERATORS.p02};}
 if(c.generator==='micro'){const q=buildMicroPuzzle({seed:c.seed,aspect});if(!q.ok)throw Error(q.reason);return {model:q.model,stacks:q.stacks,certificate:q.certificate,label:LAB_GENERATORS.micro};}
 if(c.generator==='dependencies'){const q=buildDependencyPuzzle({seed:c.seed,aspect});if(!q.ok)throw Error('Cubo de dependências sem certificado: '+q.reason);return {model:q.model,stacks:q.stacks,certificate:q.certificate,label:LAB_GENERATORS.dependencies};}
 const b=generateStrategicPuzzle({modelSeed:c.seed,collectorSeed:c.seed,aspect,profile:'normal'});
 if(!b.ok)throw Error('Cubo sem certificado: '+b.reason);
 let q=b;
 if(c.generator!=='original'){
  const p=generateRiskStacks(b.model,b,{seed:c.seed});
  if(!p.ok)throw Error('Gerador de risco indisponível nesta seed: '+p.reason);
  q=c.generator==='matched'?p.matched:p;
 }
 if(!verifySpatialWitness(b.model,q.stacks,q.certificate).ok)throw Error('Certificado inválido');
 return {model:b.model,stacks:q.stacks,certificate:q.certificate,label:LAB_GENERATORS[c.generator]};
}
