import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const out=path.join(root,'assets/thumbnails');
await mkdir(out,{recursive:true});
const server=createServer();
server.on('request',async(req,res)=>{
  try{
    const p=new URL(req.url,'http://localhost').pathname;
    if(p==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><body></body></html>');return;}
    if(!['/three.module.js','/three.core.js'].includes(p)){res.writeHead(404);res.end();return;}
    res.setHeader('Content-Type','text/javascript');res.end(await readFile(path.join(root,'node_modules/three/build',p.slice(1))));
  }catch(e){res.writeHead(500);res.end(String(e));}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
function modelSignature(m){
  const str=JSON.stringify([m.id,m.capacity,m.colors,m.voxels]);
  let hash=2166136261;
  for(let i=0;i<str.length;i++)hash=Math.imul(hash^str.charCodeAt(i),16777619);
  return (hash>>>0).toString(16);
}

try{
  browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:512,height:512},deviceScaleFactor:1});
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.evaluate(async()=>{
    const THREE=await import('/three.module.js');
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
    const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
    renderer.setPixelRatio(1);renderer.setSize(512,512);renderer.setClearColor(0,0);renderer.outputColorSpace=THREE.SRGBColorSpace;
    window.renderThumbnail=m=>{
      const scene=new THREE.Scene(),mats=m.colors.map(color=>new THREE.MeshBasicMaterial({color,vertexColors:true,toneMapped:false}));
      const lo=[0,1,2].map(i=>Math.min(...m.voxels.map(v=>v[i]))),hi=[0,1,2].map(i=>Math.max(...m.voxels.map(v=>v[i])));
      const center=lo.map((v,i)=>(v+hi[i])/2),matrix=new THREE.Matrix4();
      for(let c=0;c<mats.length;c++){
        const cells=m.voxels.filter(v=>v[3]===c);if(!cells.length)continue;
        const batch=new THREE.InstancedMesh(geometry,mats[c],cells.length);
        cells.forEach((v,i)=>{matrix.makeTranslation(v[0]-center[0],v[1]-center[1],v[2]-center[2]);batch.setMatrixAt(i,matrix)});
        scene.add(batch);
      }
      const r=Math.hypot(...hi.map((v,i)=>(v-lo[i]+1)/2));
      const camera=new THREE.OrthographicCamera(-r*1.05,r*1.05,r*1.05,-r*1.05,.1,r*8);
      camera.position.set(17,12,23).normalize().multiplyScalar(r*3);camera.lookAt(0,0,0);
      renderer.clear();renderer.render(scene,camera);
      const url=renderer.domElement.toDataURL('image/webp',.95);
      scene.children.forEach(o=>o.dispose());mats.forEach(m=>m.dispose());
      if(!url.startsWith('data:image/webp;base64,'))throw Error('WebP encoding unavailable');
      return url.split(',')[1];
    };
  });
  const manifest={};
  const source=await readFile(path.join(root,'game.js'),'utf8');
  const ids=JSON.parse(source.match(/const levels=(\[[^\]]+\])/)[1].replaceAll("'",'"'));
  for(const id of ids){
    const model=JSON.parse(await readFile(path.join(root,'models',id+'.json'),'utf8'));
    const bytes=Buffer.from(await page.evaluate(m=>window.renderThumbnail(m),model),'base64');
    if(bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP')throw Error('Invalid WebP '+id);
    await writeFile(path.join(out,id+'.webp'),bytes);
    manifest[id]={total:model.voxels.length,signature:modelSignature(model),file:id+'.webp'};
    console.log(id,bytes.length,'bytes');
  }
  await writeFile(path.join(out,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
}finally{if(browser)await browser.close();server.close();}
