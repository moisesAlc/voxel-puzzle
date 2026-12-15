// GP-13.8.4.5d: certified slot-reservation dilemma.
// Fixed geometry; seed changes color labels only, not strategic topology.
import {createSimulator} from './gameplay-simulator.mjs';
import {orbitCameras} from './spatial-solvability.mjs';
import {relaxedReachability} from './dilemma-analysis.mjs';
export function p02Fixture(seed=1){
 if(!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff)throw Error('Invalid seed');
 const palette=['#498ce0','#a78bfa','#dc4058','#edc34b'],names=['Azul','Roxo','Vermelho','Amarelo'];
 const colors=palette.map((_,i)=>palette[(i+seed-1+4)%4]),labels=names.map((_,i)=>names[(i+seed-1+4)%4]);
 const voxels=[];
 for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-3;z<=3;z++){
  const inner=x===0&&y===0&&Math.abs(z)<=2;
  voxels.push([x,y,z,inner?(Math.abs(z)===2||z===0?1:2):0]);
 }
 voxels.push([2,0,3,1],[2,1,3,3],[-2,0,-3,3],[-2,1,-3,3]);
 const model={id:'micro-p02-v1',name:'Micro P02',capacity:20,colors,names:labels,voxels};
 const stacks=[
  [{c:1,n:2},{c:2,n:1},{c:2,n:1},{c:0,n:20},{c:0,n:20},{c:0,n:18}],
  [{c:1,n:2},{c:3,n:1}],
  [{c:3,n:1}],
  [{c:3,n:1}]
 ];
 return {model,stacks};
}
function newSim(p,activeSlots,cameras){return createSimulator(p.model,p.stacks,{activeSlots,cameras,minSamples:3,maxActions:10000,cacheEnabled:true});}
export function constructP02Win(p,{activeSlots=4,first=0,cameras=orbitCameras(p.model,{aspect:.8})}={}){
 const sim=newSim(p,activeSlots,cameras),actions=[];
 const order=[0,0,0,0,0,0,1,1,2,3];
 if(first===1){order.splice(order.indexOf(1),1);order.unshift(1);}
 function step(a){const r=sim.step(a);if(r.ok)actions.push(a);return r;}
 function drain(){
  let idle=0;
  while(sim.summary().status==='playing'&&sim.snapshot().slots.some(Boolean)&&idle<cameras.length){
   const r=step({type:'tick'});if(!r.ok)return;
   if(r.launches.length){idle=0;continue;}
   idle++;if(idle<cameras.length)step({type:'rotate',camera:(sim.snapshot().camera+1)%cameras.length});
  }
 }
 for(const stack of order){if(!step({type:'select',stack}).ok)return {ok:false,reason:'Selection failed',metrics:sim.summary()};drain();}
 return {ok:sim.summary().status==='won',version:2,kind:'multi-slot-replay',activeSlots,cameras,actions,metrics:sim.summary()};
}
export function verifyP02Win(p,certificate){
 if(certificate?.kind!=='multi-slot-replay'||!Array.isArray(certificate.actions))return false;
 const sim=newSim(p,certificate.activeSlots,certificate.cameras);
 for(const a of certificate.actions)if(!sim.step(a).ok)return false;
 return sim.summary().status==='won';
}
export function buildP02({seed=1,aspect=.8,activeSlots=4}={}){
 if(![4,5,6].includes(activeSlots))throw Error('Invalid slot count');
 const p=p02Fixture(seed),cameras=orbitCameras(p.model,{aspect});
 const win=constructP02Win(p,{activeSlots:4,cameras});
 const loss=relaxedReachability(p.model,p.stacks,{activeSlots:4,first:1,maxNodes:50000});
 if(!win.ok||!verifyP02Win(p,win)||loss.status!=='proven-impossible')return {ok:false,reason:'P02 certification failed',win:win.metrics,loss};
 const certificate=activeSlots===4?win:constructP02Win(p,{activeSlots,cameras});
 if(!certificate.ok||!verifyP02Win(p,certificate))return {ok:false,reason:'Requested slot count replay failed'};
 return {ok:true,...p,certificate,contrast:{activeSlots:4,good:0,bad:1,loss}};
}
