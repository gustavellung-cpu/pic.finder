// Run with node --import tsx tools/bench-perspective.mjs [size].
// Times in-memory weighted selection separately from index creation and
// request assembly. No network, provider code, or user content.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {PerspectiveIndex,photoFeatures,fitRankRequest} from '../src/services/perspectiveIndex.ts';
import {SHORTLIST_SIZE,RANK_BYTES,isBroadDescription} from '../src/services/photoDescriptions.ts';
import {neutral,rink} from './perspective-fixtures.ts';

const count=Number(process.argv[2]||10000);
assert.ok(Number.isInteger(count)&&count>=100&&count<=50000);
const index=new PerspectiveIndex(),docs=new Map();
const started=performance.now();
for(let i=0;i<count;i++){
  const id='id-'+i;
  const item=i===count-1?rink(id,{visible_text_ocr:'ARENA 2407'}):neutral(id,{
    visible_text_ocr:i%4?'':'KVITTO '+(100000+i)+'\nTOTALT '+(i%399)+' kr',
    people_appearance_and_actions:(i%7)+' personer totalt, varav '+Math.min(i%3,i%7)+' delvis synliga.',
    situation_and_story:['Promenad utomhus i solen vid vattnet','På en brygga i skymning',
      'Mysig kväll med vänner på restaurang','Ett tomt rum','Utomhus en kall vinterdag'][i%5],
  });
  if(i===0||i===count-1)assert.ok(isBroadDescription(item));
  docs.set(id,item);
  index.put(photoFeatures(item));
}
const ids=[...docs.keys()],buildMs=Math.round(performance.now()-started);
const plan=(clue,alternatives,negative=[],text=false)=>({summary_sv:clue,
  concepts:[{clue,alternatives}],excluded_terms:negative,text_search:text});
const cases=[
  ['när vi var på isen',plan('skridskoåkning',['hockey','isrink','frusen sjö','skridskor']),true],
  ['gruppbild med vänner utomhus i solen',plan('grupp',['människor','vänner','kompisar','sällskap'])],
  ['fyra personer varav två bara syns delvis med en gul hjälm',plan('hjälm',['helmet']),true],
  ['mysig kväll vid vattnet, inte selfie',plan('mysig',['kväll','häng','sällskap','kvällsljus'],['selfie'])],
  ['"ARENA 2407"',plan('text',['skylt','siffror'],[],true),true],
  ['när vi körde en vintermtach i ishallen',plan('vintersport',['hockey','is','ishall','klubba','rink','skridskor']),true],
  ['kvitto eller viktig text',plan('kvitto',['text','receipt','dokument'],[],true)],
  ['det lilla bordet vid stolen i vardagsrummet med mattan och gardiner',plan('rum',['fönster','bord','lägenhet','solsken'])],
];
const latencies=[],serialized=[];
let largest=0;
for(let i=0;i<18;i++)for(const [query,intent,unique] of cases){
  const t=performance.now();
  const result=index.candidates(query,ids,intent);
  const mid=performance.now();
  const chosen=fitRankRequest(result.ids,docs);
  const end=performance.now();
  assert.equal(result.indexed,count);
  assert.equal(chosen.length,SHORTLIST_SIZE);
  if(unique)assert.equal(chosen[0].image_id,ids.at(-1),query);
  const size=Buffer.byteLength(JSON.stringify(chosen));
  largest=Math.max(largest,size);
  assert.ok(size<=RANK_BYTES);
  if(i>=3){latencies.push(mid-t);serialized.push(end-mid)}
}
const stats=times=>{
  times.sort((a,b)=>a-b);
  const p=q=>Number(times[Math.ceil(q*times.length)-1].toFixed(2));
  return {p50:p(.5),p95:p(.95),max:p(1)};
};
console.log(JSON.stringify({count,buildMs,queries:latencies.length,shortlist:SHORTLIST_SIZE,
  weightedMs:stats(latencies),assemblyMs:stats(serialized),largestBytes:largest,
  heapMiB:Math.round(process.memoryUsage().heapUsed/2**20)},null,2));
