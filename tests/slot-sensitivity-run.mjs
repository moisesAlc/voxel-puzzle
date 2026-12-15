import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {benchmarkSlots,sensitivityReport} from '../src/slot-sensitivity.mjs';
const heart=JSON.parse(readFileSync(new URL('../models/heart.json',import.meta.url),'utf8'));
const seeds=(process.env.BENCH_SEEDS||'1,2,3').split(',').map(Number);
const r=benchmarkSlots(heart,{seeds});mkdirSync('slot-results',{recursive:true});
writeFileSync('slot-results/gp13-8-2.json',JSON.stringify(r,null,2)+'\n');
const md=sensitivityReport(r);writeFileSync('slot-results/gp13-8-2.md',md);console.log(md);
if(r.configs.length!==2*seeds.length||r.rows.length!==r.configs.length*16)throw Error('Incomplete sensitivity panel; inspect rejected configurations');
