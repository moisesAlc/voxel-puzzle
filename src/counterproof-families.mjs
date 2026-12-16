// GP-13.9.2d: playable candidate counterexamples. Skill labels are hypotheses.
import {progressionReplay} from './strategic-progression.mjs';
import {verifyP02Win} from './micro-p02.mjs';
export const COUNTERPROOFS=Object.freeze({
 cp01:{label:'CP01 · Conservação',count:29,skill:'Contraprova experimental · validação estratégica pendente'},
 cp02:{label:'CP02 · Caudas múltiplas',count:56,skill:'Contraprova experimental · validação estratégica pendente'},
 cp03:{label:'CP03 · Reserva',count:30,skill:'Contraprova experimental · validação estratégica pendente'},
 cp04:{label:'CP04 · Informação',count:29,skill:'Contraprova experimental · validação estratégica pendente'},
 cp05:{label:'CP05 · Memória',count:54,skill:'Contraprova experimental · validação estratégica pendente'},
 cp06:{label:'CP06 · Exploração',count:56,skill:'Contraprova experimental · validação estratégica pendente'},
 cp07:{label:'CP07 · Dependências cruzadas',count:54,skill:'Contraprova experimental · validação estratégica pendente'},
 cp08:{label:'CP08 · Etapas',count:81,skill:'Contraprova experimental · validação estratégica pendente'}
});
const q=(c,n)=>({c,n});
export function counterproofFixture(kind,seed=1){
 if(!Object.hasOwn(COUNTERPROOFS,kind)||!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff)throw Error('Invalid counterproof');
 const voxels=[];let stacks,order;
 function box(cx,cy,cz,r,outer,inner){for(let x=-r;x<=r;x++)for(let y=-r;y<=r;y++)for(let z=-r;z<=r;z++)voxels.push([cx+x,cy+y,cz+z,Math.max(Math.abs(x),Math.abs(y),Math.abs(z))===r?outer:inner]);}
 if(kind==='cp01'){
  box(0,0,0,1,0,1);voxels.push([2,0,0,1],[-2,0,0,2]);
  // Full preview that has NO tail, and a short, sufficient alternative.
  stacks=[[q(1,2),q(0,13),q(0,13)],[q(2,1)],[],[]];order=[0,0,0,1];
 }else if(kind==='cp02'){
  box(-2,0,0,1,0,1);box(2,0,0,1,2,3);voxels.push([-4,0,0,1],[4,0,0,3]);
  // Both previews full, only one tail initially contains a needed shell.
  stacks=[[q(1,1),q(3,1),q(1,1),q(0,13),q(0,13)],[q(3,1),q(2,13),q(2,13)],[],[]];order=[0,0,0,0,0,1,1,1];
 }else if(kind==='cp03'){
  box(0,0,0,1,0,1);voxels.push([2,0,0,1],[-2,0,0,2],[0,2,0,3]);
  // Shell at depth four, with an alternative that consumes scarce visible color.
  stacks=[[q(1,1),q(1,1),q(2,1),q(0,13),q(0,13)],[q(3,1)],[],[]];order=[0,0,0,0,0,1];
 }else if(kind==='cp04'){
  box(0,0,0,1,0,1);voxels.push([2,0,0,2],[-2,0,0,3]);
  // Revealing the fourth position is useful, but visible shell route also exists.
  stacks=[[q(2,1),q(1,1),q(3,1),q(0,6)],[q(0,20)],[],[]];order=[1,0,0,0,0];
 }else if(kind==='cp05'){
  box(-2,0,0,1,0,1);box(2,0,0,1,2,3);
  // Separated colored surfaces; current view undercounts one region.
  stacks=[[q(0,13),q(3,1),q(0,13)],[q(2,13),q(1,1),q(2,13)],[],[]];order=[0,0,0,1,1,1];
 }else if(kind==='cp06'){
  box(0,0,-2,1,0,1);box(0,0,2,1,2,3);voxels.push([0,0,-4,1],[0,0,4,3]);
  // Opposite-facing protrusions and competing partial collectors.
  stacks=[[q(1,2),q(2,13),q(2,13)],[q(3,2),q(0,13),q(0,13)],[],[]];order=[0,1,0,0,1,1];
 }else if(kind==='cp07'){
  box(-2,0,0,1,0,1);box(2,0,0,1,2,3);
  // Cross-region collectors interleaved in both tails.
  stacks=[[q(3,1),q(0,13),q(2,13),q(0,13)],[q(1,1),q(2,13)],[],[]];order=[0,0,0,0,1,1];
 }else{
  // Three separate shells and a cyclic dependency sequence.
  box(-4,0,0,1,0,1);box(0,0,0,1,2,3);box(4,0,0,1,4,5);
  stacks=[[q(3,1),q(0,13),q(0,13),q(4,13)],[q(5,1),q(2,13),q(2,13),q(4,13)],[q(1,1)],[]];order=[0,0,0,1,1,1,0,1,2];
 }
 const palette=['#498ce0','#a78bfa','#edc34b','#dc4058','#39a96b','#f28c38'],names=['Azul','Roxo','Amarelo','Vermelho','Verde','Laranja'];
 // Seeds rotate palette labels only. Geometry and topology fixed.
 const colors=palette.map((_,i)=>palette[(i+seed%6)%6]),labels=names.map((_,i)=>names[(i+seed%6)%6]);
 const model={id:'counterproof-'+kind+'-v1',name:COUNTERPROOFS[kind].label,capacity:20,voxels,colors,names:labels};
 return {kind,model,stacks,order};
}
export function buildCounterproof(kind,{seed=1,activeSlots=4,aspect=.8}={}){
 const p=counterproofFixture(kind,seed),certificate=progressionReplay(p,p.order,{activeSlots,aspect});
 if(!certificate.ok||!verifyP02Win(p,certificate))return {ok:false,reason:'Contraprova sem certificado de vitória'};
 return {ok:true,...p,certificate,strategicStatus:'experimental'};
}
