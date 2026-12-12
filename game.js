import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
const $=id=>document.getElementById(id), host=$('scene');
let colors,names,materials,model,level=0;
const levels=['cube','croissant'];
const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(38,1,.1,100),renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));host.append(renderer.domElement);camera.position.set(17,12,23);
const controls=new OrbitControls(camera,renderer.domElement);controls.enablePan=false;controls.enableDamping=true;controls.minDistance=15;controls.maxDistance=45;
scene.add(new THREE.HemisphereLight(0xffffff,0x605070,2));const light=new THREE.DirectionalLight(0xffffff,3);light.position.set(8,15,12);scene.add(light);
const geometry=new RoundedBoxGeometry(.96,.96,.96,2,.075);
const group=new THREE.Group();scene.add(group);const dirs=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]],key=(x,y,z)=>`${x},${y},${z}`;
let vox,slots,queue,removed,ended,flights=[],last=0;
function reset(){
  group.clear();flights=[];vox=new Map();slots=Array(5).fill(null);queue=[];removed=0;ended=false;
  const min=[0,1,2].map(i=>Math.min(...model.voxels.map(v=>v[i]))),max=[0,1,2].map(i=>Math.max(...model.voxels.map(v=>v[i])));
  const center=min.map((v,i)=>(v+max[i])/2);
  for(const [x,y,z,c] of model.voxels){const mesh=new THREE.Mesh(geometry,materials[c]);mesh.position.set(x-center[0],y-center[1],z-center[2]);group.add(mesh);vox.set(key(x,y,z),{x,y,z,c,mesh});}
  // Generate a solvable queue by peeling exposed cells in batches of one color.
  const remaining=new Map(vox);
  while(remaining.size){
    const available=[...remaining.values()].filter(v=>dirs.some(([a,b,c])=>!remaining.has(key(v.x+a,v.y+b,v.z+c))));
    const counts=colors.map((_,c)=>available.filter(v=>v.c===c).length);
    const c=counts.indexOf(Math.max(...counts));let n=0;
    while(n<model.capacity){const v=[...remaining.values()].find(v=>v.c===c&&dirs.some(([a,b,d])=>!remaining.has(key(v.x+a,v.y+b,v.z+d))));if(!v)break;remaining.delete(key(v.x,v.y,v.z));n++;}
    if(!n)throw Error('Invalid voxel model');
    queue.push({c,n});
  }
  $('progress').max=model.voxels.length;
  $('level-label').textContent='FASE '+String(level+1).padStart(2,'0');
  $('next-level').hidden=true;
  const radius=Math.hypot(...max.map((v,i)=>(v-min[i]+1)/2));
  const vertical=THREE.MathUtils.degToRad(camera.fov/2), horizontal=Math.atan(Math.tan(vertical)*Math.max(.3,camera.aspect));
  const distance=radius/Math.sin(Math.min(vertical,horizontal))*1.1;
  camera.position.set(17,12,23).normalize().multiplyScalar(distance);controls.maxDistance=Math.max(45,distance*2);controls.minDistance=Math.max(4,radius*.7);controls.target.set(0,0,0);controls.update();
  say(model.name+' — escolha um coletor.');ui();
}
async function loadLevel(index){
  const response=await fetch(new URL('./models/'+levels[index]+'.json',import.meta.url));
  if(!response.ok)throw Error('Modelo indisponível: '+response.status);
  model=await response.json();level=index;$('level-select').value=String(index);colors=model.colors;names=model.names;
  if(materials)materials.forEach(m=>m.dispose());
  materials=colors.map(color=>new THREE.MeshStandardMaterial({color,roughness:.55}));
  reset();
}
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

function tick(){if(ended)return;let moved=false;for(let i=0;i<5;i++){let s=slots[i];if(!s)continue;for(let j=0;j<3&&s.n;j++){let v=[...vox.values()].find(v=>v.c===s.c&&exposed(v));if(!v)break;vox.delete(key(v.x,v.y,v.z));flights.push({mesh:v.mesh,start:v.mesh.position.clone(),t:0});playPop((i*3+j)*0.008);s.n--;removed++;moved=true}if(!s.n)slots[i]=null}if(moved)ui();if(!vox.size){ended=true;say('Você venceu!');$('next-level').hidden=false;ui()}else if(!moved&&!slots.includes(null)){ended=true;say('Sem espaços livres. Reinicie e tente outra sequência.');ui()}}
new ResizeObserver(()=>{let w=host.clientWidth,h=host.clientHeight;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix()}).observe(host);
$('restart').onclick=()=>{if(model)reset()};$('next-level').onclick=()=>loadLevel((level+1)%levels.length).catch(e=>say(e.message));$('level-select').onchange=e=>loadLevel(Number(e.target.value)).catch(err=>say(err.message));$('rotate').onclick=()=>{let p=camera.position.clone().applyAxisAngle(new THREE.Vector3(0,1,0),Math.PI/4);camera.position.copy(p);controls.update()};$('hint').onclick=()=>{let choices=queue.slice(0,4).map(q=>({c:q.c,n:[...vox.values()].filter(v=>v.c===q.c&&exposed(v)).length})).sort((a,b)=>b.n-a.n);say(choices[0]?.n?'Experimente '+names[choices[0].c]:'Nenhuma cor disponível está exposta.')};await loadLevel(0).catch(e=>{say(e.message);throw e});renderer.setAnimationLoop(t=>{if(t-last>100){last=t;tick()}for(const f of flights){f.t+=.06;f.mesh.position.copy(f.start).lerp(new THREE.Vector3(0,-9,0),Math.min(f.t,1));f.mesh.scale.setScalar(Math.max(.01,1-f.t));if(f.t>=1)group.remove(f.mesh)}flights=flights.filter(f=>f.t<1);controls.update();renderer.render(scene,camera)});
