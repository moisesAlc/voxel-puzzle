// Module workers ignore the page's import map, so the cache key from this
// worker's URL (set by game.js) is passed on to lab-cube.mjs explicitly.
const lab=import('./lab-cube.mjs'+new URL(import.meta.url).search);
self.onmessage=async({data})=>{try{const {buildCubeLab}=await lab;self.postMessage({ok:true,result:buildCubeLab(data.config,{aspect:.8})});}catch(e){self.postMessage({ok:false,error:e.message});}};
