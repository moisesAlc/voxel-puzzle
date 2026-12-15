import {buildCubeLab} from './lab-cube.mjs';
self.onmessage=({data})=>{try{self.postMessage({ok:true,result:buildCubeLab(data.config,{aspect:.8})});}catch(e){self.postMessage({ok:false,error:e.message});}};
