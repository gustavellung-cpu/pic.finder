// Replay actual local detector results with equivalent, conversational queries.
// Usage: node --import tsx tools/check-paraphrases.mjs analyses.json truth.json [--strict]
// The reference is the canonical query on the same images. No network or provider.
import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import {computeLexicalScores} from '../src/services/picfinderEngine.ts';
import {PreviewIndex} from '../src/services/previewIndex.ts';
const [file,truthFile,...flags]=process.argv.slice(2);
const read=name=>JSON.parse(readFileSync(name,'utf8'));
const truth=read(truthFile);
const items=read(file).map(({title,analysis,width,height})=>({localIdentifier:title,title,analysis,width,height}));
assert.equal(items.length,Object.keys(truth).length);
assert.equal(new Set(items.map(a=>a.title)).size,items.length);
assert.ok(items.every(a=>truth[a.title]&&a.analysis));
const n=(r,k)=>r.objects.filter(o=>o[0]===k).length;
const people=r=>n(r,0);
const edge=r=>r.objects.filter(([cls,x,y,w,h])=>cls===0&&Math.min(x-w/2,y-h/2,1-(x+w/2),1-(y+h/2))<.026).length;
const cases=[
  ['gruppbild',r=>people(r)>=3,'hela gänget','grupp bild på ett gäng personer','bild på kompisgänget','foton där vi är minst tre','bild med ett gäng människor','group photo'],
  ['flera personer',r=>people(r)>=2,'ett par eller flera personer','minst två människor','en bild med mer än en person','flera stycken på samma bild','några personer tillsammans'],
  ['fyra personer',r=>people(r)===4,'4 pers','vi fyra','en bild där vi är fyra stycken','ett sällskap på fyra','alla fyra på samma kort','group of four people'],
  ['tre personer',r=>people(r)===3,'vi tre','bara tre stycken på bilden','gruppen på tre','tre pers på ett foto','three people'],
  ['två personer',r=>people(r)===2,'ett par personer','bara vi två','vi är två på bilden','2 stycken människor','two people'],
  ['personer som syns delvis',r=>edge(r)>0,'någon i utkanten av bilden','någon syns bara till hälften','någon kom inte med helt','en del av en person syns','någon skymtar vid kanten'],
  ['gruppbild med någon vid bildkanten',r=>people(r)>=3&&edge(r)>0,'hela gänget där någon är avklippt','gruppfoto med någon som skymtar','ett gäng där någon bara syns delvis','en gruppbild där någon är halvt utanför bilden'],
  ['person med hund',r=>people(r)>0&&n(r,16)>0,'någon med en vovve','en bild med folk och en hund','hund och människor på samma foto','dog with people'],
  ['buss med personer',r=>people(r)>0&&n(r,5)>0,'bussen med folk','personer vid en buss','någon vid bussen','people with a bus'],
  ['hund',r=>n(r,16)>0,'vovven','den där bilden på min hund','bilder från hela biblioteket med hundar','kan du leta fram kortet med jycken','dog'],
  ['katt',r=>n(r,15)>0,'bilder på missen','kissen','alla foton på min katt','minns du den där katten','kitty'],
  ['hund eller katt',r=>n(r,15)+n(r,16)>0,'hund alternativt katt','vovve eller kisse','foton på antingen hunden eller katten','dog or cat'],
  ['hund utan person',r=>n(r,16)>0&&!people(r),'vovven utan människor','hund där ingen person är med','hund men inga personer','dog without people'],
  ['buss',r=>n(r,5)>0,'bus','alla bussar i mitt bibliotek','bilderna med bussen','sök i hela biblioteket efter en buss'],
  ['bil',r=>n(r,2)>0,'en bild på bilen','visa alla mina bilar','den där bilen jag såg','pictures of cars'],
  ['cykel',r=>n(r,1)>0,'cyklar','min trampcykel','trampcykel','bicycle'],
  ['dator med kopp',r=>n(r,63)>0&&n(r,41)>0,'laptopen och en mugg','bild från när jag hade datorn och koppen','computer with a cup'],
  ['giraff',r=>n(r,23)>0,'giraffer','fotot med girafferna','giraffe','hitta alla kort på giraffen'],
  ['pizza',r=>n(r,53)>0,'pizzan','när vi åt pizza','den där pizzan vi käkade','pizza vi åt'],
  ['tårta',r=>n(r,55)>0,'tårtan','bilden från när vi åt tårta','foton på tårtan','cake'],
].map(([base,test,...other])=>({base,other,expect:new Set(Object.keys(truth).filter(id=>test(truth[id])))}));
const index=new PreviewIndex();
for(const item of items)index.put(item);
const query=q=>{
  const result=index.search(q);
  assert.deepEqual(result,computeLexicalScores(q,items),q);
  return Object.keys(result).sort();
};
let missed=0,added=0,total=0,equal=0,good=0,falseMatches=0;
for(const {base,other,expect} of cases){
  const canonical=query(base);
  for(const q of other){
    const hits=query(q);
    total++;
    const unexpected=hits.filter(id=>!canonical.includes(id)),lost=canonical.filter(id=>!hits.includes(id));
    missed+=lost.length;added+=unexpected.length;
    for(const id of hits)if(expect.has(id))good++;else falseMatches++;
    if(!lost.length&&!unexpected.length)equal++;
    else console.log(q,{base,missing:lost.length,extra:unexpected.length});
  }
}
console.log({images:items.length,baseQueries:cases.length,paraphrases:total,equal,missed,added,good,falseMatches});
if(flags.includes('--strict'))assert.equal(equal,total,'Changed result set for a paraphrase');
