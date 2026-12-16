import {nextLabConfig} from './src/lab-navigation.mjs?v=gp13-solver1';
import {FAMILIES} from './src/strategic-families.mjs?v=gp13-families1';
const PROGRESSION=FAMILIES;
import {LAB_GENERATORS,validCubeConfig,cubeLabId} from './src/lab-cube.mjs?v=gp13-solver1';
import * as THREE from 'three';
import {createView} from './src/voxel-visibility.mjs';
import {findSpatialWitness,verifySpatialWitness,orbitCameras} from './src/spatial-solvability.mjs';
import {spatialCollectionStep,acknowledgeArrival,collectorStates} from './src/spatial-collection.mjs';
import {assessProgress,rotationHint} from './src/spatial-progress.mjs';
import {createVisibilityCache} from './src/visibility-cache.mjs';
import {generateStacks,validateStacks,visibleStacks} from './src/four-stacks.mjs';
import {generateVariableQueue,validateQueue,PROFILES} from './src/variable-collectors.mjs';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
const $=id=>document.getElementById(id), host=$('scene');
let colors,names,materials,model,level=0;
const levels=['training','heart','croissant','apple','strawberry','watermelon','mushroom','cake','burger','duck','bear'];
// Without WebGL the renderer throws at startup and the page stays blank.
// Explain why instead, and stop before any game state is wired up.
function webglUnavailable(error){
  host.innerHTML='<div role="alert" style="height:100%;display:grid;place-items:center;text-align:center;padding:16px;font-size:15px;line-height:1.5;color:#e1d1ff">Este jogo precisa de WebGL para mostrar o modelo 3D, e ele está desativado ou indisponível neste navegador.<br><br>Tente atualizar o navegador, ativar a aceleração de hardware ou abrir em outro aparelho.</div>';
  for(const b of document.querySelectorAll('main button'))b.disabled=true;
  throw error||Error('WebGL unavailable');
}
function hasWebGL(){try{const c=document.createElement('canvas');return !!(c.getContext('webgl2')||c.getContext('webgl'));}catch{return false;}}
if(!hasWebGL())webglUnavailable();
let renderer;
try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});}catch(e){webglUnavailable(e);}
const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(38,1,.1,100);
renderer.setPixelRatio(Math.min(devicePixelRatio,2));host.append(renderer.domElement);camera.position.set(17,12,23);
const controls=new OrbitControls(camera,renderer.domElement);controls.enablePan=false;controls.enableDamping=true;controls.minDistance=15;controls.maxDistance=45;
// VQ-09: voxel colors are unlit and independent of camera and scene lighting.
// Seamless voxels: solid unit cubes with a shading-only rounded bevel.
// Positions remain on the exact cell boundary, so no interior color can leak
// through gaps, even at intersections of four cells. Fixed vertex shading
// retains subtle edge definition without physically cutting away corners.
function createSeamlessVoxelGeometry(){
  const half=.5, bevel=.09, inner=half-bevel;
  const grid=[-half,-half+bevel/2,-inner,inner,half-bevel/2,half];
  const positions=[],normals=[],indices=[],shades=[];
  const faces=[
    [[1,0,0],[0,1,0],[0,0,1]],
    [[-1,0,0],[0,1,0],[0,0,-1]],
    [[0,1,0],[0,0,1],[1,0,0]],
    [[0,-1,0],[0,0,1],[-1,0,0]],
    [[0,0,1],[1,0,0],[0,1,0]],
    [[0,0,-1],[1,0,0],[0,-1,0]]
  ];
  for(const [n,u,v] of faces){
    const start=positions.length/3;
    for(const b of grid)for(const a of grid){
      const p=n.map((axis,i)=>axis*half+u[i]*a+v[i]*b);
      positions.push(...p);
      const normal=p.map(x=>x-THREE.MathUtils.clamp(x,-inner,inner));
      const len=Math.hypot(...normal);
      normals.push(...normal.map(x=>x/len));
      // VQ-11 option 2: fixed face shading, no dynamic lights or AO.
      // Linear RGB gains: top brighter, Z sides neutral, X sides and bottom darker.
      // Opposite lateral faces share a gain, so no side becomes excessively dark.
      const base=n[1]>0?1.18:n[1]<0?.76:n[0]!==0?.76:1;
      const edge=THREE.MathUtils.clamp((Math.max(Math.abs(a),Math.abs(b))-inner)/bevel,0,1);
      // VQ-10: visible seams without gaps; sRGB-equivalent edge contrast.
      // A 20% linear gain reduction is approximately 9% in display RGB.
      const shade=base*(1-.20*edge);
      shades.push(shade,shade,shade);
    }
    for(let y=0;y<grid.length-1;y++)for(let x=0;x<grid.length-1;x++){
      const i=start+y*grid.length+x,j=i+grid.length;
      indices.push(i,i+1,j+1,i,j+1,j);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(shades,3));
  geo.setIndex(indices);
  geo.computeBoundingBox();geo.computeBoundingSphere();
  return geo;
}
const geometry=createSeamlessVoxelGeometry();
const group=new THREE.Group();scene.add(group);const dirs=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]],key=(x,y,z)=>`${x},${y},${z}`;
let vox,slots,queue,removed,ended,flights=[],last=0;
// UX-01: versioned local save, with a separate checkpoint per model.
const SAVE_KEY='voxel-puzzle-progress-v1';
let progress=readProgress(), restoring=false, loadRequest=0;
// GP-01.1c: laboratory state never enters the campaign save or level list.
const LAB_KEY='voxel-puzzle-lab-v1';
const labNames={easy:'Fácil',normal:'Normal',hard:'Difícil',expert:'Especialista'};
let labMode=false,labConfig=null,labQueue=null,labBusy=false;
let labStore=readLabStore();
let stacks=null,initialStacks=null;
const spatialMode=()=>labMode&&labConfig?.mechanic==='spatial-stacks';
const fourMode=()=>labMode&&['four-stacks','spatial-stacks'].includes(labConfig?.mechanic);
const spatialCache=createVisibilityCache();
let gridCenter=[0,0,0],spatialRevision=0,spatialStates=[],spatialHintText='',spatialHintUntil=0;
const spatialView=()=>createView({position:camera.position.toArray().map((v,i)=>v+gridCenter[i]),target:controls.target.toArray().map((v,i)=>v+gridCenter[i]),up:camera.up.toArray(),fovY:camera.fov,aspect:camera.aspect,near:camera.near,far:camera.far});
const spatialOptions=()=>({cache:spatialCache,revision:spatialRevision});
const spatialLabels={empty:'Vazio',collecting:'Coletando','waiting-rotation':'Aguardando rotação','waiting-exposure':'Aguardando exposição',finishing:'Finalizando'};
const spatialIcons={collecting:'▶','waiting-rotation':'↻','waiting-exposure':'▣',finishing:'…'};
function paintSpatialStates(){
  for(let i=0;i<slots.length;i++){
    const e=$('slots').children[i];if(!e)continue;
    const state=spatialMode()?(spatialStates[i]||'empty'):'';
    e.dataset.spatialState=state;
    e.dataset.spatialIcon=spatialIcons[state]||'';
    if(state&&slots[i]){e.title=spatialLabels[state];e.setAttribute('aria-label',names[slots[i].c]+' '+(slots[i].n+(slots[i].pending||0))+' — '+spatialLabels[state]);}
    else{e.removeAttribute('title');e.removeAttribute('aria-label');}
  }
}
function refreshSpatialStates(){
  if(spatialMode()&&!ended)spatialStates=collectorStates(vox,slots,spatialView(),spatialOptions());
  else spatialStates=[];
  paintSpatialStates();
}
const copyStacks=value=>value.map(s=>s.map(q=>({...q})));
const availableCollectors=()=>fourMode()?stacks.map(s=>s[0]).filter(Boolean):queue.slice(0,4);
function readLabStore(){
  try{const d=JSON.parse(localStorage.getItem(LAB_KEY)||'null');if(d?.version===1&&d.games&&typeof d.games==='object'&&!Array.isArray(d.games))return d;}catch{}
  return {version:1,active:null,games:{}};
}
function persistLab(){try{localStorage.setItem(LAB_KEY,JSON.stringify(labStore));}catch{}}
function labId(config){const suffix=config.activeSlots===undefined?'':':slots'+config.activeSlots;if(config.model==='cube')return cubeLabId(config)+suffix;return ((['four-stacks','spatial-stacks'].includes(config.mechanic)?config.mechanic+':':'')+config.profile+':'+config.seed)+suffix;}
function validLabConfig(config){if(config?.activeSlots!==undefined&&![4,5,6].includes(config.activeSlots))return false;if(config?.model==='cube')return validCubeConfig(config);return config&&[undefined,'heart'].includes(config.model)&&[undefined,'linear','four-stacks','spatial-stacks'].includes(config.mechanic)&&Object.hasOwn(PROFILES,config.profile)&&Number.isSafeInteger(config.seed)&&config.seed>=0&&config.seed<=0xffffffff;}
function syncLabMode(){
  $('lab-return').hidden=!labMode;
  $('lab-banner').hidden=!labMode;
  if(labMode)$('lab-banner').textContent='Experimental · '+labNames[labConfig.profile]+' · Seed '+labConfig.seed;
}

// UX-03: achievements survive restarting a completed level.
function isUnlocked(index,free=progress.freeMode,completed=progress.completed){
  return Number.isInteger(index)&&index>=0&&index<levels.length&&
    (free||index<=1||completed.includes(levels[index])||completed.includes(levels[index-1]));
}
const levelTotals={"training":26,"heart":951,"croissant":889,"apple":679,"strawberry":693,"watermelon":740,"mushroom":637,"cake":695,"burger":834,"duck":618,"bear":726};
// UX-04.1: skip completed phases, then wrap to earlier unfinished ones.
function nextPlayableIndex(ids,current,completed,free){
  const candidates=ids.map((id,i)=>i).filter(i=>i>0&&i!==current&&!completed.includes(ids[i])&&(free||i===1||completed.includes(ids[i-1])));
  return candidates.find(i=>i>current)??candidates[0]??-1;
}
function nextAction(){
  const complete=levels.slice(1).every(id=>progress.completed.includes(id));
  const index=nextPlayableIndex(levels,level,progress.completed,progress.freeMode);
  if(index<0)return {index,complete,label:'Escolher fase'};
  const snapshot=progress.games[levels[index]];
  const partial=snapshot?.ended==='playing'&&Array.isArray(snapshot.remaining)&&
    (snapshot.slots?.some(Boolean)||snapshot.remaining.length<(galleryMetadata(levels[index])?.total??levelTotals[levels[index]]??0));
  return {index,complete,label:(partial?'Continuar':'Jogar')+' — Fase '+String(index).padStart(2,'0')};
}
let navigatingNext=false;
async function goNext(){
  if(navigatingNext||labBusy)return;
  navigatingNext=true;
  victoryLabNext.disabled=true;victoryNext.disabled=true;$('next-level').disabled=true;
  try{
    if(labMode){await loadLevel(resumeIndex());return;}
    const action=nextAction();
    if(action.index<0){await openGallery();return;}
    await loadLevel(action.index);
  }catch(e){say(e.message);if(!victoryPanel.hidden)victoryStats.textContent=e.message;}
  finally{navigatingNext=false;victoryLabNext.disabled=false;victoryNext.disabled=false;$('next-level').disabled=false;}
}
async function goNextLab(){
  if(navigatingNext||labBusy||!labMode||!ended||vox?.size)return;
  const config=nextLabConfig(labConfig);
  if(!config){openLab();return;}
  navigatingNext=true;labBusy=true;
  victoryLabNext.disabled=true;victoryNext.disabled=true;$('next-level').disabled=true;
  const oldText=victoryLabNext.textContent;
  victoryLabNext.textContent='Carregando próximo desafio…';
  try{
    // Resume existing progress; do not silently overwrite a saved challenge.
    await loadLab(config,true);
  }catch(e){say(e.message);if(!victoryPanel.hidden)victoryStats.textContent=e.message;}
  finally{
    navigatingNext=false;labBusy=false;
    victoryLabNext.disabled=false;victoryNext.disabled=false;$('next-level').disabled=false;
    if(!victoryPanel.hidden&&labConfig?.generator!==config.generator)victoryLabNext.textContent=oldText;
  }
}
function resumeIndex(){
  const active=levels.indexOf(progress.active);
  if(isUnlocked(active))return active;
  const next=levels.findIndex((id,i)=>isUnlocked(i)&&!progress.completed.includes(id));
  return next>=0?next:1;
}
function persistProgress(){try{localStorage.setItem(SAVE_KEY,JSON.stringify(progress))}catch{}}
function recordVictory(){
  if(labMode)return;
  const id=levels[level];
  if(!progress.completed.includes(id))progress.completed.push(id);
  persistProgress();
}
function readProgress(){
  try{
    const data=JSON.parse(localStorage.getItem(SAVE_KEY)||'null');
    if(data?.version===1&&data.games&&typeof data.games==='object'&&!Array.isArray(data.games))
      {
        const completed=levels.filter(id=>(Array.isArray(data.completed)&&data.completed.includes(id))||
          (data.games[id]?.ended==='won'&&Array.isArray(data.games[id].remaining)&&data.games[id].remaining.length===0));
        return {version:1,active:levels.includes(data.active)?data.active:levels[0],games:data.games,completed,freeMode:data.freeMode===true};
      }
  }catch{}
  return {version:1,active:levels[0],games:{},completed:[],freeMode:false};
}
function modelSignature(m){
  const str=JSON.stringify([m.id,m.capacity,m.colors,m.voxels]);
  let hash=2166136261;
  for(let i=0;i<str.length;i++)hash=Math.imul(hash^str.charCodeAt(i),16777619);
  return (hash>>>0).toString(16);
}
function saveProgress(){
  if(restoring||!model||!vox||!slots||!queue)return;
  // Flights already removed from the model are credited on restore, never replayed.
  const snapshot={signature:modelSignature(model),remaining:[...vox.keys()],
    slots:slots.map(s=>s&&s.n>0?{c:s.c,n:s.n}:null),
    queue:queue.map(q=>({c:q.c,n:q.n})),
    ended:ended?'lost':!vox.size?'won':'playing'};
  if(!vox.size)snapshot.ended='won';
  if(fourMode()){snapshot.mechanic=labConfig.mechanic;snapshot.stacks=copyStacks(stacks);}
  if(labMode){const id=labId(labConfig);labStore.active={...labConfig};labStore.games[id]=snapshot;persistLab();return;}
  progress.active=levels[level];progress.games[progress.active]=snapshot;
  persistProgress();
}
function validSnapshot(s){
  if(!s||s.signature!==modelSignature(model)||!Array.isArray(s.remaining)||
    !Array.isArray(s.slots)||s.slots.length!==slots.length||!Array.isArray(s.queue)||
    !['playing','won','lost'].includes(s.ended))return false;
  if(fourMode()){
    if(s.mechanic!==labConfig.mechanic||s.queue.length||!Array.isArray(s.stacks)||s.stacks.length!==4||!s.stacks.every(Array.isArray))return false;
    // Each saved column must be an exact suffix of its original column.
    if(!s.stacks.every((column,i)=>column.length<=initialStacks[i].length&&column.every((q,j)=>{const original=initialStacks[i][initialStacks[i].length-column.length+j];return q&&q.c===original.c&&q.n===original.n;})))return false;
  }else if(['four-stacks','spatial-stacks'].includes(s.mechanic))return false;
  const remaining=new Set(s.remaining);
  if(remaining.size!==s.remaining.length||s.remaining.some(k=>!vox.has(k)))return false;
  const counts=colors.map(()=>0),assigned=colors.map(()=>0);
  for(const k of remaining)counts[vox.get(k).c]++;
  const valid=q=>q&&Number.isInteger(q.c)&&q.c>=0&&q.c<colors.length&&Number.isInteger(q.n)&&q.n>0&&q.n<=(labMode?20:model.capacity);
  for(const q of (fourMode()?s.stacks.flat():s.queue)){if(!valid(q))return false;assigned[q.c]+=q.n;}
  for(const q of s.slots){if(q===null)continue;if(!valid(q))return false;assigned[q.c]+=q.n;}
  if(counts.some((n,i)=>n!==assigned[i]))return false;
  if((s.ended==='won')!==(remaining.size===0))return false;
  if(s.ended==='lost'&&s.slots.includes(null))return false;
  return true;
}
function restoreProgress(snapshot){
  if(!validSnapshot(snapshot))return false;
  const keep=new Set(snapshot.remaining);
  for(const [k,v] of vox)if(!keep.has(k)){group.remove(v.mesh);vox.delete(k);}
  spatialRevision++;spatialCache.invalidate();
  slots=snapshot.slots.map(s=>s?{...s,pending:0}:null);
  queue=snapshot.queue.map(q=>({...q}));
  if(fourMode())stacks=copyStacks(snapshot.stacks);
  removed=model.voxels.length-vox.size;
  ended=snapshot.ended!=='playing';
  if(snapshot.ended==='won'){recordVictory();say('Você venceu!');$('next-level').hidden=false;showVictory(false);}
  else if(snapshot.ended==='lost')say('Sem espaços livres. Reinicie e tente outra sequência.');
  else say(model.name+' — partida recuperada.');
  ui();return true;
}
window.addEventListener('pagehide',saveProgress);
document.addEventListener('visibilitychange',()=>{if(document.hidden)saveProgress()});
function reset(){
  hideVictory();
  stopHaptics();lastHaptic=-Infinity;clearParticles();
  for(const e of $('slots').children)if(e.getAnimations)e.getAnimations().forEach(a=>a.cancel());
  group.clear();for(const f of flights)f.node.remove();flights=[];vox=new Map();slots=Array(labMode?(labConfig.activeSlots??5):5).fill(null);queue=[];removed=0;ended=false;
  const min=[0,1,2].map(i=>Math.min(...model.voxels.map(v=>v[i]))),max=[0,1,2].map(i=>Math.max(...model.voxels.map(v=>v[i])));
  const center=min.map((v,i)=>(v+max[i])/2);
  gridCenter=center;spatialRevision=0;spatialCache.invalidate();spatialStates=[];spatialHintText='';spatialHintUntil=0;
  for(const [x,y,z,c] of model.voxels){const mesh=new THREE.Mesh(geometry,materials[c]);mesh.position.set(x-center[0],y-center[1],z-center[2]);group.add(mesh);vox.set(key(x,y,z),{x,y,z,c,mesh});}
  // Experimental queues are prevalidated; the classic generator is unchanged.
  stacks=null;
  if(fourMode()){stacks=copyStacks(initialStacks);}else if(labMode){queue=labQueue.map(q=>({...q}));}else{
  // Generate a solvable queue by peeling exposed cells in batches of one color.
  const remaining=new Map(vox);
  while(remaining.size){
    const available=[...remaining.values()].filter(v=>dirs.some(([a,b,c])=>!remaining.has(key(v.x+a,v.y+b,v.z+c))));
    const counts=colors.map((_,c)=>available.filter(v=>v.c===c).length);
    const c=counts.indexOf(Math.max(...counts));let n=0;
    while(n<model.capacity){const v=[...remaining.values()].find(v=>v.c===c&&dirs.some(([a,b,d])=>!remaining.has(key(v.x+a,v.y+b,v.z+d))));if(!v)break;remaining.delete(key(v.x,v.y,v.z));n++;}
    if(!n)throw Error('Invalid voxel model');
    queue.push({c,n});
  }}
  $('progress').max=model.voxels.length;
  $('level-label').textContent=labMode&&labConfig.model==='cube'?'LAB · Cubo · '+LAB_GENERATORS[labConfig.generator]+' · '+labConfig.seed:labMode?'LAB · '+(spatialMode()?'Visibilidade · ':fourMode()?'Pilhas · ':'')+labNames[labConfig.profile]:'FASE '+String(level).padStart(2,'0');
  syncLabMode();
  $('next-level').hidden=true;
  const radius=Math.hypot(...max.map((v,i)=>(v-min[i]+1)/2));
  const vertical=THREE.MathUtils.degToRad(camera.fov/2), horizontal=Math.atan(Math.tan(vertical)*Math.max(.3,camera.aspect));
  const distance=radius/Math.sin(Math.min(vertical,horizontal))*1.1;
  camera.position.set(17,12,23).normalize().multiplyScalar(distance);controls.maxDistance=Math.max(45,distance*2);controls.minDistance=Math.max(4,radius*.7);controls.target.set(0,0,0);controls.update();
  say(model.name+' — escolha um coletor.');ui();
}
async function loadLevel(index){
  if(!Number.isInteger(index)||!levels[index])throw Error('Fase inválida');
  if(!isUnlocked(index))throw Error('Conclua a fase anterior para desbloquear este modelo.');
  const request=++loadRequest;
  saveProgress();
  const response=await fetch(new URL('./models/'+levels[index]+'.json',import.meta.url),{cache:'no-cache'});
  if(!response.ok)throw Error('Modelo indisponível: '+response.status);
  const loaded=await response.json();
  if(request!==loadRequest)return;
  if(!isUnlocked(index))throw Error('Fase bloqueada.');
  saveProgress();
  closeTraining();
  labMode=false;labConfig=null;labQueue=null;initialStacks=null;
  model=loaded;level=index;$('level-select').value=String(index);colors=model.colors;names=model.names;
  if(materials)materials.forEach(m=>m.dispose());
  materials=colors.map(color=>new THREE.MeshBasicMaterial({color,vertexColors:true,toneMapped:false}));
  const snapshot=progress.games[levels[index]];
  restoring=true;
  try{reset();restoreProgress(snapshot);}finally{restoring=false;}
  saveProgress();
  if(level===0&&!ended)startTutorial();
}
function say(s){$('msg').textContent=s}function exposed(v){return dirs.some(([a,b,c])=>!vox.has(key(v.x+a,v.y+b,v.z+c)))}
function ui(){ saveProgress(); $('score').textContent=removed+' / '+model.voxels.length+' cubos';$('remaining').textContent=(model.voxels.length-removed)+' cubos';$('progress').value=removed;const slotHost=$('slots');slotHost.style.gridTemplateColumns='repeat('+slots.length+',minmax(0,1fr))';if(slotHost.children.length!==slots.length){slotHost.replaceChildren(...slots.map(()=>{const e=document.createElement('div');e.className='slot';return e}));}slots.forEach((s,i)=>{const e=slotHost.children[i];e.style.background=s?colors[s.c]:'';e.textContent=s?s.n+(s.pending||0):'';});renderCollectors();refreshSpatialStates();if(level===0&&(tutorialStep===1||tutorialStep===3))showTutorialStep();}
// Only column tops are actionable; previews never accept input.
function renderCollectors(){
  const host=$('queue');host.classList.toggle('four-stacks',fourMode());
  if(fourMode()){
    const previews=visibleStacks(stacks);
    host.replaceChildren(...previews.map((column,i)=>{
      const el=document.createElement('div');el.className='collector-stack';el.setAttribute('aria-label','Pilha '+(i+1));
      for(let j=0;j<3;j++){
        const q=column[j],b=document.createElement(j===0&&q?'button':'div');
        b.className=j===0?'stack-top':'stack-preview';
        if(q){b.style.background=colors[q.c];b.textContent=q.n;b.setAttribute('aria-label',names[q.c]+' '+q.n+', pilha '+(i+1)+(j?' futura':' disponível'));}
        else{b.classList.add('stack-empty');b.setAttribute('aria-hidden','true');}
        if(j===0&&q){
          b.type='button';b.disabled=ended||!slots.includes(null);
          b.onclick=()=>{if(ended||!slots.includes(null)||stacks[i][0]!==undefined&&(stacks[i][0].c!==q.c||stacks[i][0].n!==q.n)||!stacks[i].length)return;
            slots[slots.indexOf(null)]={...stacks[i].shift(),pending:0};ui();};
        }
        el.append(b);
      }
      return el;
    }));return;
  }
  host.replaceChildren(...queue.slice(0,8).map((q,i)=>{let b=document.createElement('button');b.style.background=colors[q.c];b.textContent=q.n;b.setAttribute('aria-label',names[q.c]+' '+q.n);b.disabled=i>=4||ended||!slots.includes(null)||!trainingAllowsCollector(q);b.onclick=()=>{if(b.disabled||!trainingAllowsCollector(queue[i]))return;slots[slots.indexOf(null)]={...queue.splice(i,1)[0],pending:0};ui();tutorialOnCollector()};return b}));
}
// Randomized voxel collection SFX, independent of background music.
// UX-05: independent, versioned preferences; migrate legacy toggles.
const SETTINGS_KEY='voxel-puzzle-settings-v1';
function normalizeSettings(raw={},legacy={}){
  const volume=(v,fallback)=>typeof v==='number'&&Number.isFinite(v)?Math.max(0,Math.min(1,v)):fallback;
  return {musicEnabled:typeof raw.musicEnabled==='boolean'?raw.musicEnabled:legacy.music!=='off',
    musicVolume:volume(raw.musicVolume,.3),sfxEnabled:raw.sfxEnabled!==false,
    sfxVolume:volume(raw.sfxVolume,.18),hapticsEnabled:typeof raw.hapticsEnabled==='boolean'?raw.hapticsEnabled:legacy.haptics!=='off'};
}
function readSettings(){
  let legacy={},raw={};
  try{legacy={music:localStorage.getItem('voxel-music'),haptics:localStorage.getItem('voxel-haptics')};raw=JSON.parse(localStorage.getItem(SETTINGS_KEY)||'{}')||{};}catch{}
  return normalizeSettings(raw,legacy);
}
let settings=readSettings();
function persistSettings(){try{
  localStorage.setItem(SETTINGS_KEY,JSON.stringify(settings));
  localStorage.setItem('voxel-music',settings.musicEnabled?'on':'off');
  localStorage.setItem('voxel-haptics',settings.hapticsEnabled?'on':'off');
}catch{}}

// GF-08: subtle random pitch variation, independent of background music.
const POP_PITCH_CENTS = 100;
let popContext, popGain, popBuffers = [], popLoading;
function unlockPops() {
  if(!settings.sfxEnabled||settings.sfxVolume===0)return;
  try {
    if (!popContext) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      popContext = new AudioContextClass();
      popGain = popContext.createGain();
      popGain.gain.value = settings.sfxEnabled?settings.sfxVolume:0;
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
  if (!settings.sfxEnabled||settings.sfxVolume===0||!popBuffers.length || popContext?.state !== 'running') return;
  const source = popContext.createBufferSource();
  source.buffer = popBuffers[Math.floor(Math.random()*popBuffers.length)];
  const cents = (Math.random()*2-1)*POP_PITCH_CENTS;
  source.playbackRate.value = Math.pow(2,cents/1200);
  source.connect(popGain);
  source.onended = () => source.disconnect();
  source.start(popContext.currentTime + delay);
}

// GF-01: screen-space flight continues outside the WebGL canvas to the actual collector.
const FLIGHT_MS=360;
// GF-04: optional haptic feedback, throttled for simultaneous arrivals.
const hapticSupported=typeof navigator.vibrate==='function';
let lastHaptic=-Infinity;
function vibrateGame(completed=false){
  if(!hapticSupported||!settings.hapticsEnabled||document.hidden)return;
  const now=performance.now();
  if(!completed&&now-lastHaptic<100)return;
  try{if(navigator.vibrate(completed?[24,35,24]:10))lastHaptic=now;}catch{}
}
function stopHaptics(){if(hapticSupported)try{navigator.vibrate(0)}catch{}}
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopHaptics()});
// GF-03: elastic deformation, approximately preserving projected area.
const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
// GF-05: lightweight, bounded screen-space particles on collector impact.
const PARTICLE_LIMIT=96,particles=[];
const particleCanvas=document.createElement('canvas');
particleCanvas.setAttribute('aria-hidden','true');
Object.assign(particleCanvas.style,{position:'fixed',inset:'0',width:'100%',height:'100%',pointerEvents:'none',zIndex:'999'});
document.body.append(particleCanvas);
const particleCtx=particleCanvas.getContext('2d');
let particleWidth=0,particleHeight=0,particleDpr=1,particleDirty=false;
function resizeParticles(){
  const rect=particleCanvas.getBoundingClientRect();
  particleWidth=rect.width;particleHeight=rect.height;
  particleDpr=Math.min(window.devicePixelRatio||1,2);
  const w=Math.max(1,Math.round(particleWidth*particleDpr)),h=Math.max(1,Math.round(particleHeight*particleDpr));
  if(particleCanvas.width!==w)particleCanvas.width=w;
  if(particleCanvas.height!==h)particleCanvas.height=h;
  // Use the actual backing-store/CSS ratio; mobile viewport changes can alter it.
  if(particleCtx)particleCtx.setTransform(w/Math.max(1,particleWidth),0,0,h/Math.max(1,particleHeight),0,0);
}
resizeParticles();window.addEventListener('resize',resizeParticles,{passive:true});
if(window.visualViewport)window.visualViewport.addEventListener('resize',resizeParticles,{passive:true});
new ResizeObserver(resizeParticles).observe(particleCanvas);
function clearParticles(){
  particles.length=0;
  if(particleCtx)particleCtx.clearRect(0,0,particleWidth,particleHeight);
  particleDirty=false;
}
function burstParticles(x,y,color,completed,now){
  if(!particleCtx||reducedMotion.matches||document.hidden)return;
  const count=completed?12:4;
  if(completed&&particles.length+count>PARTICLE_LIMIT)particles.splice(0,particles.length+count-PARTICLE_LIMIT);
  for(let i=0;i<count&&particles.length<PARTICLE_LIMIT;i++){
    const angle=(i/count)*Math.PI*2+(Math.random()-.5)*.5;
    const speed=(completed?65:38)+Math.random()*45;
    particles.push({x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed-22,color: i%4===0?'#fff2d7':color,size:2.5+Math.random()*(completed?4:2.5),rotation:Math.random()*Math.PI,spin:(Math.random()-.5)*8,born:now,life:(completed?420:260)+Math.random()*100});
  }
}
function animateParticles(now){
  if(!particleCtx)return;
  if(reducedMotion.matches||document.hidden){if(particleDirty||particles.length)clearParticles();return;}
  if(!particles.length&&!particleDirty)return;
  particleCtx.clearRect(0,0,particleWidth,particleHeight);
  const canvasRect=particleCanvas.getBoundingClientRect();
  for(let i=particles.length-1;i>=0;i--){
    const p=particles[i],age=Math.max(0,now-p.born),t=age/p.life;
    if(t>=1){particles.splice(i,1);continue;}
    const sec=age/1000,size=p.size*(1-.6*t);
    particleCtx.save();particleCtx.globalAlpha=(1-t)*(1-t);
    // Origins are viewport coordinates (same as getBoundingClientRect for collectors).
    // Convert to overlay-local CSS pixels before drawing on the scaled bitmap.
    particleCtx.translate(p.x-canvasRect.left+p.vx*sec,p.y-canvasRect.top+p.vy*sec+95*sec*sec);
    particleCtx.rotate(p.rotation+p.spin*sec);particleCtx.fillStyle=p.color;
    particleCtx.fillRect(-size/2,-size/2,size,size);particleCtx.restore();
  }
  particleDirty=particles.length>0;
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearParticles()});
function flightStretch(t){
  if(reducedMotion.matches)return 1;
  if(t<.16)return 1-.18*Math.sin(Math.PI*t/.16);
  if(t<.78)return 1+.30*Math.sin(Math.PI*(t-.16)/.62);
  return 1-.28*Math.sin(Math.PI*(t-.78)/.22);
}
function pulseCollector(slot){
  if(reducedMotion.matches)return;
  const target=$('slots').children[slot];
  if(!target||!target.animate)return;
  if(target.getAnimations)target.getAnimations().forEach(a=>a.cancel());
  target.animate([{transform:'scale(1.06,.93)'},{transform:'scale(.98,1.03)',offset:.55},{transform:'scale(1)'}],{duration:150,easing:'ease-out'});
}
function launchVoxel(v,slot,delay){
  camera.updateMatrixWorld();
  const p=v.mesh.getWorldPosition(new THREE.Vector3());
  const projected=p.clone().project(camera);
  const rect=renderer.domElement.getBoundingClientRect();
  const distance=p.distanceTo(camera.position);
  const size=THREE.MathUtils.clamp(rect.height/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*distance)*.96,8,42);
  const node=document.createElement('div');
  node.setAttribute('aria-hidden','true');
  Object.assign(node.style,{position:'fixed',left:'0',top:'0',width:'1px',height:'1px',pointerEvents:'none',zIndex:'1000',willChange:'transform',visibility:'hidden'});
  const cube=document.createElement('div');
  Object.assign(cube.style,{position:'absolute',width:'20px',height:'20px',left:'-10px',top:'-10px',borderRadius:'3px',background:colors[v.c],border:'1px solid #0003',boxShadow:'inset 0 3px 3px #fff5,inset -4px -4px 3px #0005,2px 3px 2px #0004',transform:'rotate(-12deg) skewY(8deg)'});
  node.append(cube);document.body.append(node);
  const x=rect.left+(projected.x+1)*rect.width/2,y=rect.top+(1-projected.y)*rect.height/2;
  group.remove(v.mesh);
  flights.push({node,x,y,size,slot,color:colors[v.c],start:performance.now()+delay});
}
// GF-07: visual-only victory celebration; no audio changes.
const victoryPanel=document.createElement('section');
victoryPanel.hidden=true;
victoryPanel.setAttribute('aria-label','Fase concluída');
Object.assign(victoryPanel.style,{position:'absolute',inset:'0',zIndex:'2',alignItems:'center',justifyContent:'center',padding:'12px',textAlign:'center'});
host.style.position='relative';
const victoryCard=document.createElement('div');
Object.assign(victoryCard.style,{background:'linear-gradient(145deg,#56328f,#302052)',border:'2px solid #d5adff',borderRadius:'20px',padding:'20px',width:'min(100%,310px)',boxShadow:'0 12px 36px #0006'});
const trophy=document.createElement('div');trophy.textContent='🏆';trophy.setAttribute('aria-hidden','true');trophy.style.fontSize='42px';
const victoryTitle=document.createElement('h2');victoryTitle.textContent='Fase concluída!';victoryTitle.style.margin='8px 0';
const victoryStats=document.createElement('p');victoryStats.style.color='#e8d5ff';
const victoryNext=document.createElement('button');victoryNext.type='button';victoryNext.style.background='#8050c9';victoryNext.style.width='100%';
victoryNext.onclick=goNext;
const victoryLabNext=document.createElement('button');victoryLabNext.type='button';victoryLabNext.hidden=true;victoryLabNext.style.width='100%';victoryLabNext.style.marginBottom='8px';victoryLabNext.style.background='#8050c9';victoryLabNext.onclick=goNextLab;
victoryCard.append(trophy,victoryTitle,victoryStats,victoryLabNext,victoryNext);victoryPanel.append(victoryCard);host.append(victoryPanel);
function hideVictory(){
  victoryPanel.hidden=true;victoryPanel.style.display='none';
  if(victoryCard.getAnimations)victoryCard.getAnimations().forEach(a=>a.cancel());
  victoryNext.disabled=false;victoryLabNext.disabled=false;victoryLabNext.hidden=true;
}
function showVictory(celebrate=true){
  const action=nextAction();
  victoryTitle.textContent=labMode?'Desafio concluído!':action.complete?'Jogo concluído!':level===0?'Treinamento concluído!':'Fase concluída!';
  victoryStats.textContent=!labMode&&action.complete?'Parabéns! Você concluiu todas as '+(levels.length-1)+' fases.':model.name+' · '+removed+' cubos coletados';
  const next=labMode?nextLabConfig(labConfig):null;
  victoryLabNext.hidden=!labMode;
  victoryLabNext.textContent=next?'Próximo desafio — '+next.generator.toUpperCase():'Escolher outro desafio';
  victoryNext.textContent=labMode?'Voltar à campanha':action.label;
  $('next-level').textContent=victoryNext.textContent;
  victoryPanel.setAttribute('aria-label',victoryTitle.textContent);
  victoryPanel.hidden=false;victoryPanel.style.display='flex';
  if(!celebrate||reducedMotion.matches)return;
  if(victoryCard.animate)victoryCard.animate([{opacity:0,transform:'translateY(14px) scale(.85)'},{opacity:1,transform:'translateY(0) scale(1.04)',offset:.72},{opacity:1,transform:'scale(1)'}],{duration:420,easing:'ease-out'});
  if(!particleCtx||document.hidden)return;
  const rect=host.getBoundingClientRect(),now=performance.now();
  const palette=['#ffcf55','#ff80c8','#a78bfa','#63e6be','#fff2d7',...colors];
  particles.length=0;
  for(let i=0;i<Math.min(72,PARTICLE_LIMIT);i++){
    const side=i%2===0?-1:1;
    particles.push({x:rect.left+rect.width*(side<0?.18:.82),y:rect.top+rect.height*.68,vx:side*(20+Math.random()*80),vy:-170-Math.random()*190,color:palette[i%palette.length],size:4+Math.random()*5,rotation:Math.random()*Math.PI,spin:(Math.random()-.5)*12,born:now,life:1000+Math.random()*550});
  }
}
function finishGame(){
  if(!vox.size&&!flights.length&&!ended){if(level===0)closeTraining();ended=true;recordVictory();say('Você venceu!');$('next-level').hidden=false;ui();showVictory();}
}
function animateFlights(now){
  let changed=false,completedCollector=false;const impacted=new Set();
  for(const f of flights){
    const target=$('slots').children[f.slot];
    if(now<f.start)continue;
    if(!target)continue;
    const rect=target.getBoundingClientRect();
    const t=Math.min(1,(now-f.start)/FLIGHT_MS), eased=t*t*(3-2*t);
    // GF-02: quadratic Bezier arc, with a bounded sideways lift.
    const tx=rect.left+rect.width/2,ty=rect.top+rect.height/2;
    const dx=tx-f.x,dy=ty-f.y;
    const bend=Math.min(85,Math.hypot(dx,dy)*.28);
    const side=f.slot<2?-1:f.slot>2?1:(dx<0?-1:1);
    const cx=THREE.MathUtils.clamp((f.x+tx)/2+side*bend,8,Math.max(8,window.innerWidth-8));
    const cy=(f.y+ty)/2-Math.min(55,bend*.65);
    const u=1-eased;
    const x=u*u*f.x+2*u*eased*cx+eased*eased*tx;
    const y=u*u*f.y+2*u*eased*cy+eased*eased*ty;
    const scale=THREE.MathUtils.lerp(f.size/20,.42,eased);
    f.node.style.visibility='visible';
    const tangentX=2*(u*(cx-f.x)+eased*(tx-cx));
    const tangentY=2*(u*(cy-f.y)+eased*(ty-cy));
    const angle=Math.atan2(tangentY,tangentX);
    const stretch=flightStretch(t);
    // Rotate the deformation axis along the path, while retaining the cube's own orientation.
    f.node.style.transform='translate3d('+x+'px,'+y+'px,0) scale('+scale+') rotate('+angle+'rad) scale('+stretch+','+(1/stretch)+') rotate('+(-angle)+'rad)';
    if(t===1){
      f.node.remove();f.done=true;const s=slots[f.slot];
      let completed=false;
      if(s){if(spatialMode()){slots=acknowledgeArrival(slots,f.slot);removed++;if(!slots[f.slot]){completedCollector=true;completed=true;}}else{s.pending--;removed++;if(!s.n&&!s.pending){slots[f.slot]=null;completedCollector=true;completed=true;}}}
      burstParticles(tx,ty,f.color,completed,now);
      playPop();
      impacted.add(f.slot);changed=true;
    }
  }
  flights=flights.filter(f=>!f.done);
  if(changed){ui();tutorialOnArrival(completedCollector);for(const slot of impacted)pulseCollector(slot);vibrateGame(completedCollector);}
  finishGame();
}
function spatialTick(){
  if(ended)return;
  const view=spatialView();
  let p=assessProgress(vox,slots,stacks,view,spatialOptions());
  // In-flight collectors can still launch; pending arrivals only suppress defeat.
  if(p.states.includes('collecting')){
    const previous=vox;
    const step=spatialCollectionStep(vox,slots,view,{perSlot:1});
    vox=step.grid;slots=step.slots;spatialRevision+=step.launches.length;
    for(const a of step.launches)launchVoxel(previous.get(a.voxel),a.slot,0);
    if(step.launches.length)ui();
    p=assessProgress(vox,slots,stacks,view,spatialOptions());
  }
  spatialStates=p.states;paintSpatialStates();
  finishGame();if(ended)return;
  if(p.defeat){ended=true;say('Bloqueio real: nenhuma cor ativa está exposta. Reinicie e tente outra sequência.');ui();return;}
  if(performance.now()<spatialHintUntil)return;
  const messages={collecting:'Coletando cubos visíveis…','in-flight':'Cubos em trânsito…',select:'Escolha um coletor ou gire o modelo.',rotate:'Gire o modelo para revelar as cores ativas.',unproven:'Explore outras perspectivas ou use Dica.',invalid:'Estado inconsistente. Reinicie o desafio.'};
  if(messages[p.status])say(messages[p.status]);
}
function spatialHint(){
  if(ended)return;
  const current=spatialView(),aspect=camera.aspect;
  const cameras=orbitCameras(model,{aspect,fovY:camera.fov,near:camera.near,far:camera.far});
  const hint=rotationHint(vox,slots,stacks,current,cameras,spatialOptions());
  let message;
  if(hint.kind==='rotate'||hint.kind==='select-and-rotate'){
    const destination=cameras[hint.cameraIndex].position.map((v,i)=>v-gridCenter[i]);
    const currentPosition=camera.position;
    const delta=THREE.MathUtils.euclideanModulo(Math.atan2(destination[0],destination[2])-Math.atan2(currentPosition.x,currentPosition.z)+Math.PI,2*Math.PI)-Math.PI;
    const elev=Math.atan2(destination[1],Math.hypot(destination[0],destination[2]))-Math.atan2(currentPosition.y,Math.hypot(currentPosition.x,currentPosition.z));
    const horizontal=Math.abs(delta)>.12?'orbite '+Math.round(Math.abs(delta)*180/Math.PI)+'° '+(delta>0?'em +azimute':'em −azimute'):'';
    const vertical=Math.abs(elev)>.12?(elev>0?'eleve':'abaixe')+' a câmera '+Math.round(Math.abs(elev)*180/Math.PI)+'°':'';
    message=(hint.kind==='select-and-rotate'?'Pilha '+(hint.stack+1)+' · ':'')+'Revele '+names[hint.color]+': '+[horizontal,vertical].filter(Boolean).join(' e ')+'.';
  }else if(hint.kind==='select')message='Experimente a pilha '+(hint.stack+1)+' ('+names[hint.color]+').';
  else if(hint.kind==='collecting'||hint.kind==='collect')message='Há cubos visíveis. A coleta é automática.';
  else if(hint.kind==='in-flight')message='Aguarde a chegada dos cubos.';
  else message='Nenhuma perspectiva amostrada revelou uma cor útil. Continue explorando.';
  spatialHintText=message;spatialHintUntil=performance.now()+6500;say(message);
}
function tick(){
  if(spatialMode()){spatialTick();return;}
  if(ended)return;let moved=false;
  for(let i=0;i<5;i++){
    const s=slots[i];if(!s)continue;
    for(let j=0;j<3&&s.n;j++){
      const v=[...vox.values()].find(v=>v.c===s.c&&exposed(v));if(!v)break;
      vox.delete(key(v.x,v.y,v.z));s.n--;s.pending++;launchVoxel(v,i,j*22);moved=true;
    }
  }
  if(moved)ui();
  finishGame();
  if(!ended&&vox.size&&!moved&&!flights.length&&!slots.includes(null)){ended=true;say('Sem espaços livres. Reinicie e tente outra sequência.');ui();}
}
// UX-02: render actual full models into cached thumbnails using one WebGL context.
const gallery=$('level-gallery'),galleryGrid=$('gallery-grid'),galleryOpen=$('gallery-open'),freeModeToggle=$('free-mode');
const galleryNames=[...$('level-select').options].map(o=>o.textContent);
// Static thumbnails are generated by CI; the gallery never renders models.
const thumbnailDir=new URL('./assets/thumbnails/',import.meta.url);
let galleryManifest={},manifestPromise=null,galleryBusy=false;
function loadGalleryManifest(){
  if(!manifestPromise)manifestPromise=fetch(new URL('manifest.json',thumbnailDir),{cache:'no-cache'})
    .then(r=>{if(!r.ok)throw Error('Manifesto indisponível');return r.json();})
    .then(data=>{galleryManifest=data;return data;})
    .catch(e=>{manifestPromise=null;throw e;});
  return manifestPromise;
}
function galleryMetadata(id){return galleryManifest[id];}
function updateGalleryCard(card,index,preview){
  const s=progress.games[levels[index]],valid=preview&&s?.signature===preview.signature&&Array.isArray(s.remaining);
  const pct=valid?Math.max(0,Math.min(100,Math.floor(100*(preview.total-s.remaining.length)/preview.total))):0;
  const locked=!isUnlocked(index),won=progress.completed.includes(levels[index]);
  card.querySelector('.gallery-status').textContent=locked?'🔒 Bloqueada':won?(valid&&s.ended==='won'?'✓ Concluída':pct?'✓ Concluída · '+pct+'%':'✓ Concluída · Jogar') :valid&&s.ended==='lost'?'Reiniciar partida':pct?'Continuar · '+pct+'%':'Jogar';
  card.classList.toggle('locked',locked);
  card.disabled=galleryBusy||locked;
  card.setAttribute('aria-label',galleryNames[index]+' — '+card.querySelector('.gallery-status').textContent);
  card.querySelector('progress').value=pct;
  card.classList.toggle('current',!labMode&&index===level);
}
function showGalleryPreview(card,id){
  const art=card.querySelector('.gallery-art');
  const img=document.createElement('img');
  img.alt='';img.width=512;img.height=512;img.decoding='async';
  const metadata=galleryMetadata(id);
  const url=new URL(id+'.webp',thumbnailDir);
  if(metadata?.signature)url.searchParams.set('v',metadata.signature);
  img.onload=()=>{art.removeAttribute('aria-busy');art.classList.remove('preview-loading');};
  img.onerror=()=>{art.replaceChildren();art.removeAttribute('aria-busy');art.classList.remove('preview-loading');art.classList.add('preview-error');art.textContent='Miniatura indisponível';};
  art.replaceChildren(img);img.src=url.href;
}
async function openGallery(){
  if(gallery.open)return;
  freeModeToggle.checked=progress.freeMode;
  saveProgress();
  galleryGrid.replaceChildren();
  for(let i=0;i<levels.length;i++){
    const card=document.createElement('button');card.type='button';card.className='gallery-card';
    const art=document.createElement('div');art.className='gallery-art preview-loading';art.setAttribute('aria-busy','true');
    const number=document.createElement('small');number.textContent='FASE '+String(i).padStart(2,'0');
    const name=document.createElement('strong');name.textContent=galleryNames[i];
    const status=document.createElement('span');status.className='gallery-status';
    const bar=document.createElement('progress');bar.max=100;bar.setAttribute('aria-label','Progresso de '+galleryNames[i]);
    card.append(art,number,name,status,bar);galleryGrid.append(card);
    updateGalleryCard(card,i,galleryMetadata(levels[i]));
    card.onclick=async()=>{
      if(galleryBusy||!isUnlocked(i))return;galleryBusy=true;freeModeToggle.disabled=true;
      galleryGrid.querySelectorAll('button').forEach(b=>b.disabled=true);
      try{await loadLevel(i);gallery.close();}catch(e){$('gallery-error').textContent=e.message;}
      finally{galleryBusy=false;freeModeToggle.disabled=false;refreshGalleryCards();}
    };
  }
  $('gallery-error').textContent='';gallery.showModal();
  // One small manifest supplies progress metadata; all images load in parallel.
  try{await loadGalleryManifest();}catch(e){if(gallery.open)$('gallery-error').textContent=e.message;}
  if(!gallery.open)return;
  [...galleryGrid.children].forEach((card,i)=>{
    if(!card.querySelector('.gallery-art img'))showGalleryPreview(card,levels[i]);
    updateGalleryCard(card,i,galleryMetadata(levels[i]));
  });
}
function refreshGalleryCards(){
  [...galleryGrid.children].forEach((card,i)=>updateGalleryCard(card,i,galleryMetadata(levels[i])));
}
async function setFreeMode(enabled){
  if(galleryBusy){syncFreeMode();return;}
  const previous=progress.freeMode;
  progress.freeMode=enabled;
  syncFreeMode();
  galleryBusy=true;freeModeToggle.disabled=true;$('settings-free').disabled=true;refreshGalleryCards();
  $('gallery-error').textContent='';$('settings-error').textContent='';
  try{
    if(!labMode&&!isUnlocked(level))await loadLevel(resumeIndex());
    persistProgress();
    if(ended&&!vox.size)showVictory(false);
  }catch(e){
    progress.freeMode=previous;freeModeToggle.checked=previous;persistProgress();
    $('gallery-error').textContent=e.message;$('settings-error').textContent=e.message;
  }finally{galleryBusy=false;freeModeToggle.disabled=false;$('settings-free').disabled=false;syncFreeMode();refreshGalleryCards();}
}
function syncFreeMode(){freeModeToggle.checked=progress.freeMode;$('settings-free').checked=progress.freeMode;}
freeModeToggle.onchange=()=>setFreeMode(freeModeToggle.checked);
galleryOpen.onclick=openGallery;
$('gallery-close').onclick=()=>{if(!galleryBusy)gallery.close();};
gallery.addEventListener('cancel',e=>{if(galleryBusy)e.preventDefault();});
gallery.addEventListener('close',()=>{$('nav-open').focus();});
// UX-04: isolated training level. Normal level checkpoints remain untouched.
const tutorial=$('tutorial-panel');
let tutorialStep=-1,tutorialBaseline=0,tutorialCleared=false;
const tutorialSteps=[
  {target:'scene',title:'Gire o modelo',body:'Arraste o cubo ou toque em Girar para observar as três cores.'},
  {target:'queue',title:'Escolha um coletor',body:'Toque em um coletor de uma cor exposta no cubo.'},
  {target:'slots',title:'Observe a coleta automática',body:'Os cubos expostos da mesma cor são recolhidos automaticamente pelo coletor selecionado.'},
  {target:'slots',title:'Gerencie os espaços',body:'Você tem cinco espaços. Observe o primeiro coletor terminar e liberar seu espaço. Depois, selecione outro coletor de uma cor exposta.'},
  {target:'queue',title:'Conclua o treinamento',body:'Colete os cubos restantes. Use Dica se precisar. Ao terminar, você poderá continuar na próxima fase disponível.'}
];
function clearTutorialHighlight(){document.querySelectorAll('.tutorial-highlight').forEach(el=>el.classList.remove('tutorial-highlight'));}
function showTutorialStep(){
  clearTutorialHighlight();
  if(level!==0||tutorialStep<0||ended)return;
  const step=tutorialSteps[tutorialStep];
  tutorial.hidden=false;
  $('tutorial-count').textContent='Treinamento · '+(tutorialStep+1)+' de '+tutorialSteps.length;
  $('tutorial-title').textContent=step.title;
  $('tutorial-text').textContent=step.body;
  $('tutorial-next').textContent='Realize a ação';
  $('tutorial-next').disabled=true;
  $('tutorial-next').hidden=tutorialStep===tutorialSteps.length-1;
  $('tutorial-back').hidden=true;
  $(step.target).classList.add('tutorial-highlight');
  if(tutorialStep===0)$('rotate').classList.add('tutorial-highlight');
  if(tutorialStep===1||tutorialStep===3){
    const candidate=[...$('queue').children].find((b,i)=>!b.disabled&&[...vox.values()].some(v=>v.c===queue[i]?.c&&exposed(v)));
    if(candidate){candidate.classList.add('tutorial-highlight');$('queue').classList.add('tutorial-highlight');}
  }
}
function closeTraining(){
  tutorialStep=-1;tutorialCleared=false;tutorial.hidden=true;clearTutorialHighlight();
}
function startTutorial(){
  if(level!==0||!model||ended)return;
  // Resuming a saved training must not require an already consumed collector.
  tutorialStep=removed>0?4:slots.some(Boolean)?2:0;
  tutorialCleared=false;tutorialBaseline=removed;
  ui();showTutorialStep();
}
function advanceTutorial(expected){
  if(level!==0||tutorialStep!==expected||tutorialStep<0||tutorialStep===tutorialSteps.length-1)return;
  tutorialStep++;
  if(tutorialStep===2)tutorialBaseline=removed;
  ui();showTutorialStep();
}
function tutorialOnRotation(){advanceTutorial(0);}
function tutorialOnCollector(){
  if(level!==0)return;
  if(tutorialStep===1)advanceTutorial(1);
  else if(tutorialStep===3&&tutorialCleared)advanceTutorial(3);
}
function tutorialOnArrival(completed){
  if(level!==0)return;
  if(completed)tutorialCleared=true;
  if(tutorialStep===2&&removed>tutorialBaseline)advanceTutorial(2);
  if(tutorialStep===3&&tutorialCleared){ui();showTutorialStep();}
}
function trainingAllowsCollector(q){
  if(level!==0||tutorialStep<0||tutorialStep===4)return true;
  if(tutorialStep!==1&&!(tutorialStep===3&&tutorialCleared))return false;
  return [...vox.values()].some(v=>v.c===q.c&&exposed(v));
}
$('tutorial-open').onclick=async()=>{
  try{if(level!==0)await loadLevel(0);if(level===0){closeTraining();reset();startTutorial();}}catch(e){say(e.message);}
};
$('tutorial-skip').onclick=goNext;
$('tutorial-next').onclick=null;
$('tutorial-back').onclick=null;
let tutorialCameraStart=null;
controls.addEventListener('start',()=>{tutorialCameraStart=level===0&&tutorialStep===0?camera.position.clone():null;});
controls.addEventListener('end',()=>{if(tutorialCameraStart&&tutorialCameraStart.clone().normalize().distanceTo(camera.position.clone().normalize())>.01)tutorialOnRotation();tutorialCameraStart=null;});
// UX-05: modal settings; audio changes are applied immediately.
const settingsDialog=$('settings-dialog'), resetDialog=$('reset-dialog');
const music=$('background-music'),musicButton=$('music-toggle');
let settingsBusy=false;
function startMusic(){if(settings.musicEnabled&&settings.musicVolume>0&&music.paused)music.play().catch(()=>{});}
function applySettings(gesture=false){
  music.volume=settings.musicVolume;
  if(!settings.musicEnabled||settings.musicVolume===0)music.pause();else if(gesture)startMusic();
  musicButton.textContent=settings.musicEnabled?'🔊 Música: ligada':'🔇 Música: desligada';
  musicButton.setAttribute('aria-pressed',String(settings.musicEnabled));
  musicButton.setAttribute('aria-label',settings.musicEnabled?'Desativar música':'Ativar música');
  if(popGain)popGain.gain.value=settings.sfxEnabled?settings.sfxVolume:0;
  if(!settings.hapticsEnabled)stopHaptics();
  $('settings-music').checked=settings.musicEnabled;
  $('settings-sfx').checked=settings.sfxEnabled;
  $('settings-haptics').checked=settings.hapticsEnabled;
  $('settings-haptics').disabled=!hapticSupported;
  $('settings-haptics-note').hidden=hapticSupported;
  for(const [id,value] of [['music',settings.musicVolume],['sfx',settings.sfxVolume]]){
    $('settings-'+id+'-volume').value=Math.round(value*100);
    $('settings-'+id+'-value').textContent=Math.round(value*100)+'%';
  }
  syncFreeMode();
}
function changeSettings(patch){Object.assign(settings,patch);persistSettings();applySettings(true);}
document.addEventListener('pointerdown',e=>{if(e.target!==musicButton)startMusic();},{passive:true});
document.addEventListener('keydown',e=>{if(e.target!==musicButton)startMusic();});
musicButton.onclick=()=>changeSettings({musicEnabled:!settings.musicEnabled});
$('settings-music').onchange=e=>changeSettings({musicEnabled:e.target.checked});
$('settings-sfx').onchange=e=>{changeSettings({sfxEnabled:e.target.checked});if(settings.sfxEnabled)unlockPops();};
$('settings-haptics').onchange=e=>{changeSettings({hapticsEnabled:e.target.checked});if(settings.hapticsEnabled)vibrateGame();};
$('settings-music-volume').oninput=e=>changeSettings({musicVolume:Number(e.target.value)/100});
$('settings-sfx-volume').oninput=e=>{changeSettings({sfxVolume:Number(e.target.value)/100});unlockPops();};
$('settings-free').onchange=e=>setFreeMode(e.target.checked);
$('settings-open').onclick=()=>{if(settingsBusy||galleryBusy||navigatingNext)return;saveProgress();applySettings();$('settings-error').textContent='';settingsDialog.showModal();};
$('settings-close').onclick=()=>{if(!settingsBusy&&!galleryBusy)settingsDialog.close();};
settingsDialog.addEventListener('cancel',e=>{if(settingsBusy||galleryBusy||resetDialog.open)e.preventDefault();});
settingsDialog.addEventListener('close',()=>{$('settings-open').focus();});
$('settings-training').onclick=async()=>{
  if(settingsBusy||galleryBusy)return;
  settingsBusy=true;
  try{await loadLevel(0);closeTraining();reset();startTutorial();settingsDialog.close();}
  catch(e){$('settings-error').textContent=e.message;}
  finally{settingsBusy=false;}
};
$('settings-reset').onclick=()=>{if(!settingsBusy&&!galleryBusy)resetDialog.showModal();};
$('reset-cancel').onclick=()=>{if(!settingsBusy)resetDialog.close();};
resetDialog.addEventListener('cancel',e=>{if(settingsBusy)e.preventDefault();});
$('reset-confirm').onclick=async()=>{
  if(settingsBusy||galleryBusy)return;
  settingsBusy=true;$('reset-confirm').disabled=true;$('reset-cancel').disabled=true;
  $('reset-error').textContent='';
  // Fetch first: an unavailable training model must not destroy progress.
  const request=++loadRequest;
  try{
    const response=await fetch(new URL('./models/training.json',import.meta.url),{cache:'no-cache'});
    if(!response.ok)throw Error('Não foi possível carregar o treinamento.');
    const loaded=await response.json();
    if(request!==loadRequest)throw Error('Operação interrompida.');
    if(loaded.id!=='training'||!Array.isArray(loaded.voxels)||!loaded.voxels.length||!Array.isArray(loaded.colors)||!Array.isArray(loaded.names))throw Error('Modelo inválido.');
    // All checkpoints and achievements are discarded; audio preferences remain.
    restoring=true;
    try{
      progress={version:1,active:levels[0],games:{},completed:[],freeMode:false};
      closeTraining();labMode=false;labConfig=null;labQueue=null;initialStacks=null;model=loaded;level=0;$('level-select').value='0';colors=model.colors;names=model.names;
      if(materials)materials.forEach(m=>m.dispose());
      materials=colors.map(color=>new THREE.MeshBasicMaterial({color,vertexColors:true,toneMapped:false}));
      reset();
    }finally{restoring=false;}
    saveProgress();startTutorial();syncFreeMode();refreshGalleryCards();
    resetDialog.close();settingsDialog.close();
  }catch(e){$('reset-error').textContent=e.message;}
  finally{settingsBusy=false;$('reset-confirm').disabled=false;$('reset-cancel').disabled=false;}
};
// Laboratory shares the renderer and collection engine, not campaign state.
const labDialog=$('lab-dialog');
function selectedLab(){
  const raw=$('lab-seed').value.trim();
  const cube=$('lab-model').value==='cube';
  const config={activeSlots:Number($('lab-slots').value),model:cube?'cube':'heart',generator:cube?$('lab-generator').value:undefined,mechanic:cube?'spatial-stacks':$('lab-mechanic').value,profile:cube?'normal':$('lab-profile').value,seed:raw===''?NaN:Number(raw)};
  if(!Number.isSafeInteger(config.seed)||config.seed<0||config.seed>0xffffffff)throw Error('Informe uma seed inteira de 0 a 4294967295.');
  if(!validLabConfig(config))throw Error('Modelo ou gerador incompatível com esta versão. Atualize a página.');
  return config;
}
function syncLabDialog(){
  let config,validationError='';
  try{config=selectedLab();}catch(e){validationError=e.message;}
  const s=config&&labStore.games[labId(config)];
  $('lab-continue').disabled=labBusy||!s;
  $('lab-start').disabled=labBusy||!config;
  $('lab-random').disabled=labBusy;
  const cube=$('lab-model').value==='cube';
  const exercise=PROGRESSION[$('lab-generator').value],total=cube?(exercise?.count??67):951;
  $('lab-slots').disabled=labBusy;$('lab-model').disabled=labBusy;$('lab-generator').disabled=labBusy||!cube;$('lab-generator').hidden=!cube;$('lab-generator-label').hidden=!cube;$('lab-mechanic').disabled=labBusy||cube;$('lab-profile').disabled=labBusy||cube;$('lab-seed').disabled=labBusy;
  if(cube){$('lab-mechanic').value='spatial-stacks';$('lab-profile').value='normal';}
  $('lab-art').hidden=cube;$('lab-model-title').textContent=cube?'Micro-puzzle — Experimental':'Coração — Experimental';$('lab-model-note').textContent=cube?(exercise?exercise.count+' voxels · '+exercise.skill:'67 voxels · 4 cores · 4 pilhas · 4 a 6 espaços. Experimento de reserva de slots.'):'951 voxels · Coletores de capacidade variável · Progresso independente';
  $('lab-close').disabled=labBusy;
  $('lab-status').textContent=validationError?'Configuração inválida: '+validationError:s&&Array.isArray(s.remaining)?'Partida salva · '+Math.floor(100*(total-s.remaining.length)/total)+'% · '+({won:'Concluída',lost:'Derrota',playing:'Em andamento'}[s.ended]||''):'Nenhuma partida salva para esta combinação.';
}
function openLab(){
  if(labBusy||galleryBusy||settingsBusy||navigatingNext)return;
  saveProgress();
  const active=labMode?labConfig:labStore.active;
  const config=validLabConfig(active)&&(active.model!=='cube'||(active.generator==='p02'||Object.hasOwn(PROGRESSION,active.generator)))?active:{model:'cube',generator:'f02',mechanic:'spatial-stacks',profile:'normal',seed:1,activeSlots:4};
  $('lab-slots').value=String(config.activeSlots??4);$('lab-model').value=config.model||'heart';$('lab-generator').value=config.generator||'f02';$('lab-mechanic').value=config.mechanic||'linear';$('lab-profile').value=config.profile;$('lab-seed').value=String(config.seed);
  $('lab-error').textContent='';syncLabDialog();labDialog.showModal();
}
function generateCubeInWorker(config){return new Promise((resolve,reject)=>{
  const worker=new Worker(new URL('./src/lab-cube-worker.mjs?v=gp13-solver1',import.meta.url),{type:'module'});
  const timer=setTimeout(()=>finish(new Error('Geração excedeu 120 segundos. Tente outra seed.')),120000);
  function finish(err,result){clearTimeout(timer);worker.terminate();if(err)reject(err);else resolve(result);}
  worker.onmessage=({data})=>data.ok?finish(null,data.result):finish(new Error(data.error));worker.onerror=()=>finish(new Error('Falha no gerador experimental.'));worker.postMessage({config});
});}
async function loadLab(config,resume=true){
  if(!validLabConfig(config))throw Error('Configuração inválida.');
  const request=++loadRequest;
  saveProgress();
  const cube=config.model==='cube';let loaded,cubeResult;
  if(cube){$('lab-status').textContent='Gerando e certificando cubo…';cubeResult=await generateCubeInWorker(config);loaded=cubeResult.model;}
  else{const response=await fetch(new URL('./models/heart.json',import.meta.url),{cache:'no-cache'});if(!response.ok)throw Error('Modelo experimental indisponível.');loaded=await response.json();}
  const useSpatial=config.mechanic==='spatial-stacks';
  const useStacks=useSpatial||config.mechanic==='four-stacks';
  const generated=cube?cubeResult:useStacks?generateStacks(loaded,config):generateVariableQueue(loaded,config);
  if(!cube){const validation=useStacks?validateStacks(loaded,generated.stacks,generated.solution):validateQueue(loaded,generated);
  if(!validation.ok)throw Error('Fila experimental sem solução: '+validation.reason);
  if(useSpatial){
    const aspect=Math.max(.3,Math.min(.8,camera.aspect));
    const proof=findSpatialWitness(loaded,generated.stacks,generated.solution,{cameras:orbitCameras(loaded,{aspect}),maxChecks:5000});
    if(!proof.ok||!verifySpatialWitness(loaded,generated.stacks,proof.certificate).ok)throw Error('Solução espacial não comprovada para esta configuração. Experimente outra seed.');
  }
  }
  if(request!==loadRequest)throw Error('Carregamento interrompido.');
  saveProgress();
  closeTraining();
  labMode=true;labConfig={...config};labQueue=useStacks?null:generated;initialStacks=useStacks?copyStacks(generated.stacks):null;
  // level stays a valid campaign index, but all experimental writes are routed separately.
  model={...loaded,name:cube?'Cubo — '+cubeResult.label:useSpatial?'Coração — Visibilidade':useStacks?'Coração — Quatro pilhas':'Coração — Experimental'};level=1;
  colors=model.colors;names=model.names;
  if(materials)materials.forEach(m=>m.dispose());
  materials=colors.map(color=>new THREE.MeshBasicMaterial({color,vertexColors:true,toneMapped:false}));
  const snapshot=resume?labStore.games[labId(config)]:null;
  restoring=true;
  try{reset();if(snapshot&&!restoreProgress(snapshot))say('Save experimental incompatível — desafio reiniciado.');}
  finally{restoring=false;}
  saveProgress();
}
async function launchLab(resume){
  if(labBusy)return;
  $('lab-error').textContent='';
  try{
    const config=selectedLab();
    if(!resume&&labStore.games[labId(config)]&&!window.confirm('Reiniciar este desafio experimental? O progresso desta combinação será substituído.'))return;
    labBusy=true;syncLabDialog();
    await loadLab(config,resume);
    labDialog.close();if(gallery.open)gallery.close();
  }catch(e){$('lab-error').textContent=e.message;}
  finally{labBusy=false;syncLabDialog();}
}
$('lab-open').onclick=openLab;
$('lab-gallery-open').onclick=openLab;
$('lab-close').onclick=()=>{if(!labBusy)labDialog.close();};
labDialog.addEventListener('cancel',e=>{if(labBusy)e.preventDefault();});
$('lab-slots').onchange=syncLabDialog;$('lab-model').onchange=syncLabDialog;$('lab-generator').onchange=syncLabDialog;$('lab-mechanic').onchange=syncLabDialog;$('lab-profile').onchange=syncLabDialog;$('lab-seed').oninput=syncLabDialog;
$('lab-random').onclick=()=>{const n=new Uint32Array(1);crypto.getRandomValues(n);$('lab-seed').value=String(n[0]);syncLabDialog();};
$('lab-start').onclick=()=>launchLab(false);
$('lab-continue').onclick=()=>launchLab(true);
$('lab-return').onclick=goNext;
applySettings();persistSettings();
// UX-06: modal navigation uses the existing action handlers.
const navDialog=$('nav-dialog'),navOpen=$('nav-open');
navOpen.onclick=()=>{if(settingsBusy||galleryBusy||labBusy||navigatingNext)return;saveProgress();navDialog.showModal();navOpen.setAttribute('aria-expanded','true');};
$('nav-close').onclick=()=>navDialog.close();
navDialog.addEventListener('close',()=>{navOpen.setAttribute('aria-expanded','false');if(!gallery.open&&!labDialog.open&&!settingsDialog.open)navOpen.focus();});
for(const id of ['gallery-open','tutorial-open','lab-open','lab-return']){
  const button=$(id),handler=button.onclick;
  button.onclick=async e=>{navDialog.close();await handler?.call(button,e);};
}
new ResizeObserver(()=>{
  const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;
  renderer.setSize(w,h,false);
  camera.aspect=w/h;camera.updateProjectionMatrix();
}).observe(host);
$('restart').onclick=()=>{if(model){closeTraining();reset();if(level===0)startTutorial();}};$('next-level').onclick=()=>{navDialog.close();return goNext();};$('level-select').onchange=e=>loadLevel(Number(e.target.value)).catch(err=>say(err.message));$('rotate').onclick=()=>{let p=camera.position.clone().applyAxisAngle(new THREE.Vector3(0,1,0),Math.PI/4);camera.position.copy(p);controls.update();tutorialOnRotation()};$('hint').onclick=()=>{if(spatialMode()){spatialHint();return;}let choices=availableCollectors().map(q=>({c:q.c,n:[...vox.values()].filter(v=>v.c===q.c&&exposed(v)).length})).sort((a,b)=>b.n-a.n);say(choices[0]?.n?'Experimente '+names[choices[0].c]:'Nenhuma cor disponível está exposta.')};await loadLevel(resumeIndex()).catch(async e=>{say(e.message);if(resumeIndex()===1)throw e;await loadLevel(1)});renderer.setAnimationLoop(t=>{if(spatialMode())controls.update();if(!gallery.open&&!settingsDialog.open&&!resetDialog.open&&!labDialog.open&&!navDialog.open&&t-last>100){last=t;tick()}animateFlights(t);animateParticles(t);if(!spatialMode())controls.update();renderer.render(scene,camera)});
