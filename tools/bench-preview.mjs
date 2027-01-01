// CPU-only replay of real local analyses. Repeat the library for timing only.
// node --import tsx tools/bench-preview.mjs analyses.json cases.json [size]
import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import {computeLexicalScores} from '../src/services/picfinderEngine.ts';
import {PreviewIndex} from '../src/services/previewIndex.ts';

const [file,casesFile,n='10000']=process.argv.slice(2);
const read=name=>JSON.parse(readFileSync(name,'utf8'));
const records=read(file).map(({title,analysis,width,height})=>({localIdentifier:title,title,analysis,width,height}));
const cases=read(casesFile).map(c=>c.q);
const reference=new PreviewIndex();
for(const photo of records)reference.put(photo);
assert.equal(reference.size,records.length);
for(const q of cases)assert.deepEqual(reference.search(q),computeLexicalScores(q,records),q);

const items=Array.from({length:Number(n)},(_,i)=>({...records[i%records.length],localIdentifier:'photo-'+i}));
const index=new PreviewIndex();
const start=performance.now();
for(const item of items)index.put(item);
const buildMs=Math.round(performance.now()-start);
const durations=[],full=[];
const queries=['hund','ett gäng där någon bara syns delvis','fyrabenta vänner','svart katt eller brun hund',
  'vi fyra vid bussen','en gruppbild med blå buss','cykel utan människor','hunden','höga berg','solnedgång över vattnet'];
for(let j=0;j<4;j++)for(const query of queries){
  const t=performance.now();
  const hits=index.search(query);
  const a=performance.now();
  const baseline=computeLexicalScores(query,items);
  const b=performance.now();
  assert.deepEqual(hits,baseline,query);
  if(j){durations.push(a-t);full.push(b-a)}
}
function metrics(list){
  list.sort((a,b)=>a-b);
  const pct=p=>+list[Math.ceil(list.length*p)-1].toFixed(2);
  return {p50:pct(.50),p95:pct(.95),max:pct(1)};
}
console.log({sameResults:cases.length,images:records.length,timingRecords:index.size,buildMs,
  warmSearches:durations.length,fullMs:metrics(full),indexedMs:metrics(durations)});
