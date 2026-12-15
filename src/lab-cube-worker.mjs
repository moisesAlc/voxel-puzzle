import {buildCubeLab} from './lab-cube.mjs?v=gp13-progression2';
self.onmessage=({data})=>{try{self.postMessage({ok:true,result:buildCubeLab(data.config,{aspect:.8})});}catch(e){self.postMessage({ok:false,error:e.message});}};
