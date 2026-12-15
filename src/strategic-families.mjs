// GP-13.8.4.6: distinct experimental geometry/queue fixtures.
import {progressionReplay} from './strategic-progression.mjs';
import {verifyP02Win} from './micro-p02.mjs';
import {relaxedReachability} from './dilemma-analysis.mjs';
export const FAMILIES=Object.freeze({
 f02:{label:'F02 · Escassez',count:29,skill:'Competição pela oferta de uma cor.'},
 f03:{label:'F03 · Capacidade',count:45,skill:'Capacidades diferentes e exposição futura.'},
 f04:{label:'F04 · Dependências cruzadas',count:54,skill:'Duas regiões e duas cadeias de coletores.'},
 f05:{label:'F05 · Regiões',count:81,skill:'Remoção progressiva de regiões.'},
 f06:{label:'F06 · Combinado',count:56,skill:'Competição e dependências em conjunto.'}
});
const q=(c,n)=>({c,n});
export function familyFixture(kind,seed=1){
 if(!Object.hasOwn(FAMILIES,kind)||!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff)throw Error('Invalid family');
 const voxels=[];let stacks,order;
 function cube(cx,cy,cz,r,outer,inner){
  for(let x=-r;x<=r;x++)for(let y=-r;y<=r;y++)for(let z=-r;z<=r;z++)voxels.push([cx+x,cy+y,cz+z,Math.max(Math.abs(x),Math.abs(y),Math.abs(z))===r?outer:inner]);
 }
 if(kind==='f02'){
  cube(0,0,0,1,0,1);voxels.push([2,0,0,1],[2,1,0,1]);
  stacks=[[q(1,2),q(0,13),q(0,13)],[q(1,1)],[],[]];order=[0,0,0,1];
 }else if(kind==='f03'){
  for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-2;z<=2;z++)voxels.push([x,y,z,x===0&&y===0&&Math.abs(z)<2?1:0]);
  stacks=[[q(1,2),q(0,20)],[q(0,12),q(1,1)],[q(0,10)],[]];order=[1,2,0,0,1];
 }else if(kind==='f04'){
  cube(-2,0,0,1,0,1);cube(2,0,0,1,2,3);
  stacks=[[q(3,1),q(0,13),q(0,13)],[q(1,1),q(2,13),q(2,13)],[],[]];order=[0,0,0,1,1,1];
 }else if(kind==='f05'){
  for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-4;z<=4;z++)voxels.push([x,y,z,x===0&&y===0&&Math.abs(z)<4?1:z<0?0:2]);
  // 33 left, 41 right shell, 7 core.
  stacks=[[q(0,17),q(1,3),q(2,20)],[q(0,16),q(2,20),q(1,4)],[q(2,1)],[]];order=[0,1,0,0,1,2,1];
 }else{
  cube(-2,0,0,1,0,1);cube(2,0,0,1,2,3);voxels.push([-4,0,0,1],[4,0,0,3]);
  stacks=[[q(1,2),q(2,13),q(2,13)],[q(3,2),q(0,13),q(0,13)],[],[]];order=[0,0,0,1,1,1];
 }
 const palette=['#498ce0','#a78bfa','#edc34b','#dc4058'],names=['Azul','Roxo','Amarelo','Vermelho'];
 const model={id:'family-'+kind+'-v1',name:FAMILIES[kind].label,capacity:20,voxels,colors:palette.map((_,i)=>palette[(i+seed)%4]),names:names.map((_,i)=>names[(i+seed)%4])};
 return {kind,model,stacks,order};
}
export function buildFamily(kind,{seed=1,activeSlots=4,aspect=.8}={}){
 const p=familyFixture(kind,seed);
 const certificate=progressionReplay(p,p.order,{activeSlots,aspect});
 if(!certificate.ok||!verifyP02Win(p,certificate))return {ok:false,reason:'Certificado de vitória não encontrado'};
 return {ok:true,...p,certificate};
}
export function familyAnalysis(p,{activeSlots=4}={}){
 return p.stacks.flatMap((s,first)=>{
  if(!s.length)return [];
  const order=p.order.slice(),i=order.indexOf(first);order.splice(i,1);order.unshift(first);
  const w=progressionReplay(p,order,{activeSlots});
  if(w.ok&&verifyP02Win(p,w))return [{first,status:'recoverable',peak:w.metrics.maxOccupied}];
  const r=relaxedReachability(p.model,p.stacks,{activeSlots,first,maxNodes:20000});
  return [{first,status:r.status==='proven-impossible'?'irreversible':'unknown',relaxation:r}];
 });
}
