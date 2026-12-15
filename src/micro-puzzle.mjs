// GP-13.8.4.5b: controlled playable dilemma, not a proven planning-depth ladder.
import {orbitCameras,findSpatialWitness,verifySpatialWitness} from './spatial-solvability.mjs';
export function buildMicroPuzzle({seed=1,aspect=.8}={}){
 if(!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff)throw Error('Invalid seed');
 const voxels=[];for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-3;z<=3;z++)voxels.push([x,y,z,x===0&&y===0&&Math.abs(z)<=2?1:0]);
 voxels.push([2,0,3,2]);
 const model={id:'micro-dilemma-v1',name:'Micro P01',capacity:20,colors:['#498ce0','#a78bfa','#edc34b'],names:['Azul','Roxo','Amarelo'],voxels};
 // Both initial blue collectors have identical capacity; the second
 // reveals premature core demand, the first reveals enabling shell demand.
 const stacks=[[{c:0,n:1},{c:0,n:19},{c:0,n:20},{c:0,n:17}],[{c:0,n:1},{c:1,n:1},{c:1,n:1}],[{c:1,n:1},{c:1,n:1},{c:1,n:1}],[{c:2,n:1}]];
 const solution=[0,1,0,0,0,1,1,2,2,2,3],cameras=orbitCameras(model,{aspect});
 const proof=findSpatialWitness(model,stacks,solution,{cameras,maxChecks:20000});
 if(!proof.ok||!verifySpatialWitness(model,stacks,proof.certificate).ok)return {ok:false,reason:proof.reason??'Replay failed',model};
 return {ok:true,model,stacks,solution,certificate:proof.certificate};
}
