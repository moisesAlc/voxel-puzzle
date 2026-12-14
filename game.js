import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
const $=id=>document.getElementById(id), host=$('scene');
let colors,names,materials,model,level=0;
const levels=['heart','croissant','apple','strawberry','watermelon','mushroom','cake','burger','duck','bear'];
const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(38,1,.1,100),renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});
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
// UX-03: achievements survive restarting a completed level.
function isUnlocked(index,free=progress.freeMode,completed=progress.completed){
  return Number.isInteger(index)&&index>=0&&index<levels.length&&
    (free||index===0||completed.includes(levels[index])||completed.includes(levels[index-1]));
}
function resumeIndex(){
  const active=levels.indexOf(progress.active);
  if(isUnlocked(active))return active;
  const next=levels.findIndex((id,i)=>isUnlocked(i)&&!progress.completed.includes(id));
  return next>=0?next:0;
}
function persistProgress(){try{localStorage.setItem(SAVE_KEY,JSON.stringify(progress))}catch{}}
function recordVictory(){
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
  progress.active=levels[level];progress.games[progress.active]=snapshot;
  persistProgress();
}
function validSnapshot(s){
  if(!s||s.signature!==modelSignature(model)||!Array.isArray(s.remaining)||
    !Array.isArray(s.slots)||s.slots.length!==5||!Array.isArray(s.queue)||
    !['playing','won','lost'].includes(s.ended))return false;
  const remaining=new Set(s.remaining);
  if(remaining.size!==s.remaining.length||s.remaining.some(k=>!vox.has(k)))return false;
  const counts=colors.map(()=>0),assigned=colors.map(()=>0);
  for(const k of remaining)counts[vox.get(k).c]++;
  const valid=q=>q&&Number.isInteger(q.c)&&q.c>=0&&q.c<colors.length&&Number.isInteger(q.n)&&q.n>0&&q.n<=model.capacity;
  for(const q of s.queue){if(!valid(q))return false;assigned[q.c]+=q.n;}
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
  slots=snapshot.slots.map(s=>s?{...s,pending:0}:null);
  queue=snapshot.queue.map(q=>({...q}));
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
  group.clear();for(const f of flights)f.node.remove();flights=[];vox=new Map();slots=Array(5).fill(null);queue=[];removed=0;ended=false;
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
  model=loaded;level=index;$('level-select').value=String(index);colors=model.colors;names=model.names;
  if(materials)materials.forEach(m=>m.dispose());
  materials=colors.map(color=>new THREE.MeshBasicMaterial({color,vertexColors:true,toneMapped:false}));
  const snapshot=progress.games[levels[index]];
  restoring=true;
  try{reset();restoreProgress(snapshot);}finally{restoring=false;}
  saveProgress();
}
function say(s){$('msg').textContent=s}function exposed(v){return dirs.some(([a,b,c])=>!vox.has(key(v.x+a,v.y+b,v.z+c)))}
function ui(){ saveProgress(); $('score').textContent='Coletados: '+removed;$('remaining').textContent=(model.voxels.length-removed)+' cubos';$('progress').value=removed;const slotHost=$('slots');if(slotHost.children.length!==slots.length){slotHost.replaceChildren(...slots.map(()=>{const e=document.createElement('div');e.className='slot';return e}));}slots.forEach((s,i)=>{const e=slotHost.children[i];e.style.background=s?colors[s.c]:'';e.textContent=s?s.n+(s.pending||0):'';});$('queue').replaceChildren(...queue.slice(0,8).map((q,i)=>{let b=document.createElement('button');b.style.background=colors[q.c];b.textContent=q.n;b.setAttribute('aria-label',names[q.c]+' '+q.n);b.disabled=i>=4||ended||!slots.includes(null);b.onclick=()=>{slots[slots.indexOf(null)]={...queue.splice(i,1)[0],pending:0};ui();tutorialOnCollector()};return b}));if(tutorialStep===1)showTutorialStep();}
// Randomized voxel collection SFX, independent of background music.
const POP_VOLUME = 0.18;
// GF-08: subtle random pitch variation, independent of background music.
const POP_PITCH_CENTS = 100;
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
let hapticEnabled=true,lastHaptic=-Infinity;
try{hapticEnabled=localStorage.getItem('voxel-haptics')!=='off'}catch{}
const hapticButton=document.createElement('button');
hapticButton.type='button';hapticButton.id='haptic-toggle';
function syncHaptics(){
  hapticButton.textContent=hapticEnabled?'Vibração: ON':'Vibração: OFF';
  hapticButton.setAttribute('aria-pressed',String(hapticEnabled));
}
function vibrateGame(completed=false){
  if(!hapticSupported||!hapticEnabled||document.hidden)return;
  const now=performance.now();
  if(!completed&&now-lastHaptic<100)return;
  try{if(navigator.vibrate(completed?[24,35,24]:10))lastHaptic=now;}catch{}
}
function stopHaptics(){if(hapticSupported)try{navigator.vibrate(0)}catch{}}
if(hapticSupported){
  $('music-toggle').after(hapticButton);syncHaptics();
  hapticButton.addEventListener('click',()=>{
    hapticEnabled=!hapticEnabled;
    try{localStorage.setItem('voxel-haptics',hapticEnabled?'on':'off')}catch{}
    syncHaptics();if(!hapticEnabled)stopHaptics();else vibrateGame();
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopHaptics()});
}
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
victoryNext.onclick=async()=>{victoryNext.disabled=true;try{await loadLevel((level+1)%levels.length)}catch(e){say(e.message);victoryStats.textContent=e.message;victoryNext.disabled=false}};
victoryCard.append(trophy,victoryTitle,victoryStats,victoryNext);victoryPanel.append(victoryCard);host.append(victoryPanel);
function hideVictory(){
  victoryPanel.hidden=true;victoryPanel.style.display='none';
  if(victoryCard.getAnimations)victoryCard.getAnimations().forEach(a=>a.cancel());
  victoryNext.disabled=false;
}
function showVictory(celebrate=true){
  victoryStats.textContent=model.name+' · '+removed+' cubos coletados';
  victoryNext.textContent=level===levels.length-1?'Voltar à fase 01':'Próxima fase →';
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
  if(!vox.size&&!flights.length&&!ended){if(tutorialStep>=0)endTutorial();ended=true;recordVictory();say('Você venceu!');$('next-level').hidden=false;ui();showVictory();}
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
      if(s){s.pending--;removed++;if(!s.n&&!s.pending){slots[f.slot]=null;completedCollector=true;completed=true;}}
      burstParticles(tx,ty,f.color,completed,now);
      playPop();
      impacted.add(f.slot);changed=true;
    }
  }
  flights=flights.filter(f=>!f.done);
  if(changed){ui();tutorialOnArrival();for(const slot of impacted)pulseCollector(slot);vibrateGame(completedCollector);}
  finishGame();
}
function tick(){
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
const previews=new Map();
let galleryGeneration=0,galleryBusy=false;
async function getPreview(id){
  if(previews.has(id))return previews.get(id);
  const response=await fetch(new URL('./models/'+id+'.json',import.meta.url),{cache:'no-cache'});
  if(!response.ok)throw Error('Modelo indisponível');
  const m=await response.json();
  const previewScene=new THREE.Scene();
  const mats=m.colors.map(color=>new THREE.MeshBasicMaterial({color,vertexColors:true,toneMapped:false}));
  const lo=[0,1,2].map(i=>Math.min(...m.voxels.map(v=>v[i]))),hi=[0,1,2].map(i=>Math.max(...m.voxels.map(v=>v[i])));
  const center=lo.map((n,i)=>(n+hi[i])/2);
  const matrix=new THREE.Matrix4();
  for(let c=0;c<mats.length;c++){
    const cells=m.voxels.filter(v=>v[3]===c);
    if(!cells.length)continue;
    const batch=new THREE.InstancedMesh(geometry,mats[c],cells.length);
    cells.forEach((v,i)=>{matrix.makeTranslation(v[0]-center[0],v[1]-center[1],v[2]-center[2]);batch.setMatrixAt(i,matrix);});
    previewScene.add(batch);
  }
  const radius=Math.hypot(...hi.map((v,i)=>(v-lo[i]+1)/2));
  const pc=new THREE.OrthographicCamera(-radius*1.05,radius*1.05,radius*1.05,-radius*1.05,.1,radius*8);
  pc.position.set(17,12,23).normalize().multiplyScalar(radius*3);pc.lookAt(0,0,0);
  const target=new THREE.WebGLRenderTarget(256,256,{depthBuffer:true});
  target.texture.colorSpace=THREE.SRGBColorSpace;
  const previous=renderer.getRenderTarget();
  let url;
  try{
    renderer.setRenderTarget(target);renderer.clear();renderer.render(previewScene,pc);
    const pixels=new Uint8Array(256*256*4);renderer.readRenderTargetPixels(target,0,0,256,256,pixels);
    const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
    const ctx=canvas.getContext('2d'),im=ctx.createImageData(256,256);
    for(let y=0;y<256;y++)im.data.set(pixels.subarray((255-y)*1024,(256-y)*1024),y*1024);
    ctx.putImageData(im,0,0);url=canvas.toDataURL('image/png');
  }finally{renderer.setRenderTarget(previous);target.dispose();previewScene.children.forEach(o=>o.dispose());mats.forEach(o=>o.dispose());}
  const result={url,total:m.voxels.length,signature:modelSignature(m)};
  previews.set(id,result);return result;
}
function updateGalleryCard(card,index,preview){
  const s=progress.games[levels[index]],valid=preview&&s?.signature===preview.signature&&Array.isArray(s.remaining);
  const pct=valid?Math.max(0,Math.min(100,Math.floor(100*(preview.total-s.remaining.length)/preview.total))):0;
  const locked=!isUnlocked(index),won=progress.completed.includes(levels[index]);
  card.querySelector('.gallery-status').textContent=locked?'🔒 Bloqueada':won?(valid&&s.ended==='won'?'✓ Concluída':pct?'✓ Concluída · '+pct+'%':'✓ Concluída · Jogar') :valid&&s.ended==='lost'?'Reiniciar partida':pct?'Continuar · '+pct+'%':'Jogar';
  card.classList.toggle('locked',locked);
  card.disabled=galleryBusy||locked;
  card.setAttribute('aria-label',galleryNames[index]+' — '+card.querySelector('.gallery-status').textContent);
  card.querySelector('progress').value=pct;
  card.classList.toggle('current',index===level);
}
function showGalleryPreview(card,preview){
  const art=card.querySelector('.gallery-art');
  if(art.querySelector('img'))return;
  const img=document.createElement('img');img.src=preview.url;img.alt='';
  art.replaceChildren(img);
  art.removeAttribute('aria-busy');
  art.classList.remove('preview-loading','preview-error');
}
async function openGallery(){
  if(gallery.open)return;
  if(tutorialStep>=0)endTutorial();
  freeModeToggle.checked=progress.freeMode;
  saveProgress();const generation=++galleryGeneration;
  galleryGrid.replaceChildren();
  for(let i=0;i<levels.length;i++){
    const card=document.createElement('button');card.type='button';card.className='gallery-card';
    const art=document.createElement('div');art.className='gallery-art preview-loading';art.setAttribute('aria-busy','true');
    const number=document.createElement('small');number.textContent='FASE '+String(i+1).padStart(2,'0');
    const name=document.createElement('strong');name.textContent=galleryNames[i];
    const status=document.createElement('span');status.className='gallery-status';
    const bar=document.createElement('progress');bar.max=100;bar.setAttribute('aria-label','Progresso de '+galleryNames[i]);
    card.append(art,number,name,status,bar);galleryGrid.append(card);
    const cached=previews.get(levels[i]);
    if(cached)showGalleryPreview(card,cached);
    updateGalleryCard(card,i,cached);
    card.onclick=async()=>{
      if(galleryBusy||!isUnlocked(i))return;galleryBusy=true;freeModeToggle.disabled=true;
      galleryGrid.querySelectorAll('button').forEach(b=>b.disabled=true);
      try{await loadLevel(i);gallery.close();}catch(e){$('gallery-error').textContent=e.message;}
      finally{galleryBusy=false;freeModeToggle.disabled=false;refreshGalleryCards();}
    };
  }
  $('gallery-error').textContent='';gallery.showModal();
  for(let i=0;i<levels.length;i++){
    if(generation!==galleryGeneration||!gallery.open)break;
    const card=galleryGrid.children[i];
    if(previews.has(levels[i]))continue;
    try{
      const preview=await getPreview(levels[i]);
      if(generation!==galleryGeneration||!gallery.open)break;
      showGalleryPreview(card,preview);
      updateGalleryCard(card,i,preview);
    }catch{
      if(generation!==galleryGeneration||!gallery.open)break;
      const art=card.querySelector('.gallery-art');
      art.classList.remove('preview-loading');art.classList.add('preview-error');
      art.removeAttribute('aria-busy');art.textContent='Miniatura indisponível';
    }
    await new Promise(resolve=>requestAnimationFrame(resolve));
  }
}
function refreshGalleryCards(){
  [...galleryGrid.children].forEach((card,i)=>updateGalleryCard(card,i,previews.get(levels[i])));
}
freeModeToggle.onchange=async()=>{
  if(galleryBusy){freeModeToggle.checked=progress.freeMode;return;}
  const previous=progress.freeMode;
  progress.freeMode=freeModeToggle.checked;
  galleryBusy=true;freeModeToggle.disabled=true;refreshGalleryCards();
  $('gallery-error').textContent='';
  try{
    if(!isUnlocked(level))await loadLevel(resumeIndex());
    persistProgress();
  }catch(e){
    progress.freeMode=previous;freeModeToggle.checked=previous;persistProgress();
    $('gallery-error').textContent=e.message;
  }finally{galleryBusy=false;freeModeToggle.disabled=false;refreshGalleryCards();}
};
galleryOpen.onclick=openGallery;
$('gallery-close').onclick=()=>{if(!galleryBusy)gallery.close();};
gallery.addEventListener('cancel',e=>{if(galleryBusy)e.preventDefault();});
gallery.addEventListener('close',()=>{galleryGeneration++;galleryOpen.focus();});
// UX-04: contextual, non-modal tutorial; never resets or blocks a saved game.
const TUTORIAL_KEY='voxel-puzzle-tutorial-v1';
const tutorial=$('tutorial-panel');
let tutorialStep=-1,tutorialBaseline=0,tutorialRotated=false,tutorialPicked=false,tutorialSeen=false;
try{tutorialSeen=localStorage.getItem(TUTORIAL_KEY)==='done'}catch{}
const tutorialSteps=[
  {target:'scene',title:'Gire o modelo',body:'Arraste o objeto para observar outros lados ou toque em Girar. Procure as cores expostas.'},
  {target:'queue',title:'Escolha um coletor',body:'Toque em um dos quatro coletores disponíveis. Escolha uma cor que esteja visível no objeto.'},
  {target:'slots',title:'Veja os cubos voarem',body:'Os cubos expostos da mesma cor são coletados automaticamente. O número diminui quando chegam ao coletor.'},
  {target:'slots',title:'Use os cinco espaços com cuidado',body:'Cada coletor ocupa um espaço até terminar. Se todos estiverem ocupados e nenhuma cor puder ser coletada, você perde.'},
  {target:'hint',title:'Planeje sua próxima jogada',body:'Use Dica para encontrar uma cor exposta. Remova todos os cubos para vencer e desbloquear a próxima fase.'}
];
function clearTutorialHighlight(){document.querySelectorAll('.tutorial-highlight').forEach(el=>el.classList.remove('tutorial-highlight'));}
function showTutorialStep(){
  clearTutorialHighlight();
  if(tutorialStep<0)return;
  const step=tutorialSteps[tutorialStep];
  tutorial.hidden=false;
  $('tutorial-count').textContent='Tutorial · '+(tutorialStep+1)+' de '+tutorialSteps.length;
  $('tutorial-title').textContent=step.title;
  $('tutorial-text').textContent=step.body;
  $('tutorial-next').textContent=tutorialStep===tutorialSteps.length-1?'Concluir':'Avançar';
  $('tutorial-back').disabled=tutorialStep===0;
  $(step.target).classList.add('tutorial-highlight');
  if(tutorialStep===0)$('rotate').classList.add('tutorial-highlight');
  if(tutorialStep===1){
    const candidate=[...$('queue').children].find(b=>!b.disabled);
    if(candidate)candidate.classList.add('tutorial-highlight');
  }
}
function endTutorial(){
  tutorialStep=-1;tutorial.hidden=true;clearTutorialHighlight();tutorialSeen=true;
  try{localStorage.setItem(TUTORIAL_KEY,'done')}catch{}
}
function startTutorial(){
  if(!model)return;
  tutorialStep=0;tutorialBaseline=removed;tutorialRotated=false;tutorialPicked=false;
  showTutorialStep();
}
function advanceTutorial(){
  if(tutorialStep<0)return;
  if(tutorialStep===tutorialSteps.length-1){endTutorial();return;}
  tutorialStep++;
  if(tutorialStep===2)tutorialBaseline=removed;
  showTutorialStep();
}
function tutorialOnRotation(){
  if(tutorialStep!==0)return;
  tutorialRotated=true;advanceTutorial();
}
function tutorialOnCollector(){
  if(tutorialStep!==1)return;
  tutorialPicked=true;advanceTutorial();
}
function tutorialOnArrival(){
  if(tutorialStep===2&&removed>tutorialBaseline)advanceTutorial();
}
$('tutorial-open').onclick=startTutorial;
$('tutorial-skip').onclick=endTutorial;
$('tutorial-next').onclick=advanceTutorial;
$('tutorial-back').onclick=()=>{if(tutorialStep>0){tutorialStep--;if(tutorialStep===2)tutorialBaseline=removed;showTutorialStep();}};
let tutorialCameraStart=null;
controls.addEventListener('start',()=>{tutorialCameraStart=tutorialStep===0?camera.position.clone():null;});
controls.addEventListener('end',()=>{if(tutorialCameraStart&&tutorialCameraStart.distanceTo(camera.position)>.05)tutorialOnRotation();tutorialCameraStart=null;});
new ResizeObserver(()=>{let w=host.clientWidth,h=host.clientHeight;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix()}).observe(host);
$('restart').onclick=()=>{if(model)reset()};$('next-level').onclick=()=>loadLevel((level+1)%levels.length).catch(e=>say(e.message));$('level-select').onchange=e=>loadLevel(Number(e.target.value)).catch(err=>say(err.message));$('rotate').onclick=()=>{let p=camera.position.clone().applyAxisAngle(new THREE.Vector3(0,1,0),Math.PI/4);camera.position.copy(p);controls.update();tutorialOnRotation()};$('hint').onclick=()=>{let choices=queue.slice(0,4).map(q=>({c:q.c,n:[...vox.values()].filter(v=>v.c===q.c&&exposed(v)).length})).sort((a,b)=>b.n-a.n);say(choices[0]?.n?'Experimente '+names[choices[0].c]:'Nenhuma cor disponível está exposta.')};await loadLevel(resumeIndex()).catch(async e=>{say(e.message);if(resumeIndex()===0)throw e;await loadLevel(0)});if(!tutorialSeen&&!ended)startTutorial();renderer.setAnimationLoop(t=>{if(!gallery.open&&t-last>100){last=t;tick()}animateFlights(t);animateParticles(t);controls.update();renderer.render(scene,camera)});
