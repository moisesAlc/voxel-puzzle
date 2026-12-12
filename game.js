import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
const $=id=>document.getElementById(id), host=$('scene');
const colors=['#b66140','#e73be9','#353239','#eec35b','#39b87d'],names=['Marrom','Roxo','Preto','Amarelo','Verde'];
const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(38,1,.1,100),renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));host.append(renderer.domElement);camera.position.set(17,12,23);
const controls=new OrbitControls(camera,renderer.domElement);controls.enablePan=false;controls.enableDamping=true;controls.minDistance=15;controls.maxDistance=45;
scene.add(new THREE.HemisphereLight(0xffffff,0x605070,2));const light=new THREE.DirectionalLight(0xffffff,3);light.position.set(8,15,12);scene.add(light);
const geometry=new RoundedBoxGeometry(.96,.96,.96,2,.075),materials=colors.map(color=>new THREE.MeshStandardMaterial({color,roughness:.55}));
const group=new THREE.Group();scene.add(group);const dirs=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]],key=(x,y,z)=>`${x},${y},${z}`;
let vox,slots,queue,removed,ended,flights=[],last=0;
function reset(){group.clear();flights=[];vox=new Map();slots=Array(5).fill(null);queue=[];removed=0;ended=false;for(let x=0;x<12;x++)for(let y=0;y<8;y++)for(let z=0;z<6;z++){let d=Math.min(x,11-x,y,7-y,z,5-z),c=d===0?(y===0||y===7?0:y===1||y===6?1:y===2||y===5?((x+z)%6===0?1:2):((x+z)%5===0?1:y===3?0:2)):d===1?((x+y+z)%3===0?4:3):1;let mesh=new THREE.Mesh(geometry,materials[c]);mesh.position.set(x-5.5,y-3.5,z-2.5);group.add(mesh);vox.set(key(x,y,z),{x,y,z,c,mesh});}let packs=colors.map((_,c)=>{let n=[...vox.values()].filter(v=>v.c===c).length;return Array.from({length:Math.ceil(n/40)},(_,i)=>({c,n:Math.min(40,n-i*40)}))});while(packs.some(p=>p.length))for(let c of [0,2,1,3,4])if(packs[c].length)queue.push(packs[c].shift());say('Escolha um coletor da cor dos cubos expostos.');ui();}
function say(s){$('msg').textContent=s}function exposed(v){return dirs.some(([a,b,c])=>!vox.has(key(v.x+a,v.y+b,v.z+c)))}
function ui(){ $('score').textContent='Coletados: '+removed;$('remaining').textContent=vox.size+' cubos';$('progress').value=removed;$('slots').replaceChildren(...slots.map(s=>{let e=document.createElement('div');e.className='slot';if(s){e.style.background=colors[s.c];e.textContent=s.n}return e}));$('queue').replaceChildren(...queue.slice(0,8).map((q,i)=>{let b=document.createElement('button');b.style.background=colors[q.c];b.textContent=q.n;b.setAttribute('aria-label',names[q.c]+' '+q.n);b.disabled=i>=4||ended||!slots.includes(null);b.onclick=()=>{slots[slots.indexOf(null)]=queue.splice(i,1)[0];ui()};return b}));}
// Randomized voxel collection SFX, independent of background music.
const POP_VOLUME = 0.18;
let popContext, popGain, popBuffers = [], popLoading;
function unlockPops() {
  try {
    if (!popContext) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      popContext = new AudioContextClass();
      popGain = popContext.createGain();
      popGain.gain.value = POP_VOLUME;
      const limiter = popContext.createDynamicsCompressor();
      popGain.connect(limiter);
      limiter.connect(popContext.destination);
    }
    if (popContext.state !== 'running') popContext.resume().catch(() => {});
    if (!popLoading) {
      popLoading = Promise.allSettled(Array.from({length:20}, (_, i) =>
        fetch(new URL('./assets/audio/sfx/pop_' + String(i+1).padStart(2,'0') + '.wav', import.meta.url))
          .then(response => { if (!response.ok) throw new Error('SFX HTTP '+response.status); return response.arrayBuffer(); })
          .then(bytes => popContext.decodeAudioData(bytes))
          .then(buffer => { popBuffers.push(buffer); })
      ));
    }
  } catch (error) { console.warn('SFX initialization failed', error); }
}
document.addEventListener('pointerdown', unlockPops, {passive:true});
document.addEventListener('keydown', unlockPops);
function playPop(delay = 0) {
  if (!popBuffers.length || popContext?.state !== 'running') return;
  const source = popContext.createBufferSource();
  source.buffer = popBuffers[Math.floor(Math.random()*popBuffers.length)];
  source.connect(popGain);
  source.onended = () => source.disconnect();
  source.start(popContext.currentTime + delay);
}

function tick(){if(ended)return;let moved=false;for(let i=0;i<5;i++){let s=slots[i];if(!s)continue;for(let j=0;j<3&&s.n;j++){let v=[...vox.values()].find(v=>v.c===s.c&&exposed(v));if(!v)break;vox.delete(key(v.x,v.y,v.z));flights.push({mesh:v.mesh,start:v.mesh.position.clone(),t:0});playPop((i*3+j)*0.008);s.n--;removed++;moved=true}if(!s.n)slots[i]=null}if(moved)ui();if(!vox.size){ended=true;say('Você venceu!');ui()}else if(!moved&&!slots.includes(null)){ended=true;say('Sem espaços livres. Reinicie e tente outra sequência.');ui()}}
new ResizeObserver(()=>{let w=host.clientWidth,h=host.clientHeight;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix()}).observe(host);
$('restart').onclick=reset;$('rotate').onclick=()=>{let p=camera.position.clone().applyAxisAngle(new THREE.Vector3(0,1,0),Math.PI/4);camera.position.copy(p);controls.update()};$('hint').onclick=()=>{let choices=queue.slice(0,4).map(q=>({c:q.c,n:[...vox.values()].filter(v=>v.c===q.c&&exposed(v)).length})).sort((a,b)=>b.n-a.n);say(choices[0]?.n?'Experimente '+names[choices[0].c]:'Nenhuma cor disponível está exposta.')};reset();renderer.setAnimationLoop(t=>{if(t-last>100){last=t;tick()}for(const f of flights){f.t+=.06;f.mesh.position.copy(f.start).lerp(new THREE.Vector3(0,-9,0),Math.min(f.t,1));f.mesh.scale.setScalar(Math.max(.01,1-f.t));if(f.t>=1)group.remove(f.mesh)}flights=flights.filter(f=>f.t<1);controls.update();renderer.render(scene,camera)});
