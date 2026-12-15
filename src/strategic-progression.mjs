// GP-13.8.4.5e: small controlled exercises before P02.
import {createSimulator} from './gameplay-simulator.mjs';
import {orbitCameras} from './spatial-solvability.mjs';
import {verifyP02Win} from './micro-p02.mjs';
import {relaxedReachability} from './dilemma-analysis.mjs';
export const PROGRESSION=Object.freeze({
 capacity:{label:'I1 · Capacidade',count:29,skill:'Compare a capacidade com a oferta visível.'},
 preview:{label:'I2 · Antecipação',count:29,skill:'Observe o próximo coletor antes de selecionar.'},
 reserve:{label:'I3 · Reserva',count:29,skill:'Reserve espaço para a cor que abre o modelo.'},
 cross:{label:'I4 · Dependências',count:30,skill:'Coordene a abertura de duas pilhas.'}
});
const q=(c,n)=>({c,n});
export function progressionFixture(kind,seed=1){
 if(!Object.hasOwn(PROGRESSION,kind)||!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff)throw Error('Invalid progression config');
 const voxels=[];
 for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)voxels.push([x,y,z,x===0&&y===0&&z===0?1:0]);
 voxels.push([2,0,0,1],[-2,0,0,2]);
 if(kind==='cross')voxels.push([0,2,0,2]);
 const shell=[q(0,13),q(0,13)];
 let stacks,order;
 if(kind==='capacity'){
  stacks=[[q(1,2)],[q(2,1),...shell],[],[]];order=[1,1,1,0];
 }else if(kind==='preview'){
  stacks=[[q(1,1),...shell],[q(1,1)],[q(2,1)],[]];order=[0,0,0,1,2];
 }else if(kind==='reserve'){
  stacks=[[q(1,2),...shell],[q(2,1)],[],[]];order=[0,0,0,1];
 }else{
  stacks=[[q(1,2),q(2,1)],[q(2,1),...shell],[],[]];order=[0,1,1,1,0];
 }
 const palette=['#498ce0','#a78bfa','#edc34b'],names=['Azul','Roxo','Amarelo'];
 const model={id:'progression-'+kind+'-v1',name:PROGRESSION[kind].label,capacity:20,voxels,colors:palette.map((_,i)=>palette[(i+seed)%3]),names:names.map((_,i)=>names[(i+seed)%3])};
 return {model,stacks,order,kind};
}
export function progressionReplay(p,order=p.order,{activeSlots=4,aspect=.8}={}){
 const cameras=orbitCameras(p.model,{aspect}),sim=createSimulator(p.model,p.stacks,{cameras,activeSlots,maxActions:10000,cacheEnabled:true}),actions=[];
 const step=a=>{const r=sim.step(a);if(r.ok)actions.push(a);return r;};
 for(const stack of order){
  if(!step({type:'select',stack}).ok)return {ok:false,metrics:sim.summary()};
  let idle=0;
  while(sim.summary().status==='playing'&&sim.snapshot().slots.some(Boolean)&&idle<cameras.length){
   const r=step({type:'tick'});if(!r.ok)break;
   if(r.launches.length){idle=0;continue;}
   idle++;if(idle<cameras.length)step({type:'rotate',camera:(sim.snapshot().camera+1)%cameras.length});
  }
 }
 return {ok:sim.summary().status==='won',version:2,kind:'multi-slot-replay',activeSlots,cameras,actions,metrics:sim.summary()};
}
export function buildProgression(kind,{seed=1,activeSlots=4,aspect=.8}={}){
 const p=progressionFixture(kind,seed),certificate=progressionReplay(p,p.order,{activeSlots,aspect});
 if(!certificate.ok||!verifyP02Win(p,certificate))return {ok:false,reason:'Progression replay failed'};
 return {ok:true,...p,certificate};
}
export function assessProgression(p,{activeSlots=4,maxNodes=10000}={}){
 const choices=p.stacks.flatMap((s,first)=>{
  if(!s.length)return [];
  const order=p.order.slice(),i=order.indexOf(first);order.splice(i,1);order.unshift(first);
  const w=progressionReplay(p,order,{activeSlots});
  const relaxed=w.ok?null:relaxedReachability(p.model,p.stacks,{activeSlots,first,maxNodes});
  return [{first,status:w.ok&&verifyP02Win(p,w)?'recoverable':relaxed?.status==='proven-impossible'?'irreversible':'unknown',maxOccupied:w.metrics.maxOccupied,relaxed}];
 });
 // Observable structural diagnostics, not a proof of epistemic sufficiency.
 const visibleGate=p.stacks.some(s=>s.slice(0,3).some(q=>q.c===0));
 return {kind:p.kind,activeSlots,choices,visibleGate,previewDepth:3,referenceMaxOccupied:p.certificate?.metrics.maxOccupied};
}
