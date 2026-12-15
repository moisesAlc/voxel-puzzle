import {buildMicroPuzzle} from '../src/micro-puzzle.mjs';
import {analyzeFirstChoices} from '../src/dilemma-analysis.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
const p=buildMicroPuzzle();if(!p.ok)throw Error(p.reason);
const rows=[4,5,6].map(activeSlots=>({activeSlots,choices:analyzeFirstChoices(p,{activeSlots,maxNodes:20000})}));
mkdirSync('dilemma-results',{recursive:true});writeFileSync('dilemma-results/p01.json',JSON.stringify(rows,null,2));console.log(JSON.stringify(rows.map(r=>({...r,choices:r.choices.map(({witness,...c})=>({...c,witnessLength:witness?.length}))}))));
