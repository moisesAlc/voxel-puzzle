import {readFileSync} from 'node:fs';
import {structuralMetrics,preliminarySCI} from '../src/structural-metrics.mjs';
for(const id of ['heart','strategic-cube']){
 const model=JSON.parse(readFileSync(new URL('../models/'+id+'.json',import.meta.url),'utf8'));
 const metrics=structuralMetrics(model);
 console.log('GP-13.4 '+id+' '+JSON.stringify({metrics,sci:preliminarySCI(metrics)}));
}
