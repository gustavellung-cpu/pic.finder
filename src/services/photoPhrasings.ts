import {computeLexicalScores,type IndexedAsset} from './picfinderEngine';
import {subjectTerms} from './photoVocabulary';

const numbers=['noll','en','två','tre','fyra','fem','sex','sju','åtta','nio','tio','elva','tolv'];
const number=(n:number)=>numbers[n]??String(n);
const definite=new Map(Object.entries({
  hund:'hunden',katt:'katten',bil:'bilen',buss:'bussen',cykel:'cykeln',tåg:'tåget',båt:'båten',
  häst:'hästen',motorcykel:'motorcykeln',flygplan:'flygplanet',dator:'datorn',kopp:'koppen',
  giraff:'giraffen',bok:'boken',tårta:'tårtan',pizza:'pizzan',elefant:'elefanten',fågel:'fågeln',
}));
const natural=new Map(Object.entries({
  hund:'Bilden på vovven',katt:'Kortet med kissen',bil:'Bilden på bilen',cykel:'Min trampcykel',
  dator:'Bilden med laptopen',kopp:'Fotot med muggen',mobiltelefon:'Bilden med mobilen',
  tårta:'Tårtan vi åt',pizza:'Pizzan vi käkade',
}));
const colors=new Set('röd blå grön gul svart vit lila rosa grå brun orange'.split(' '));
const cache=new WeakMap<IndexedAsset,string[]>();

// Suggestions are local search requests, not captions. Never surface OCR,
// private notes or guessed names in a chip. Verify every generated phrase
// against the same asset using the real offline search before showing it.
export function photoPhrasings(photo:IndexedAsset) {
  const prior=cache.get(photo);
  if(prior)return prior;
  const {analysis,describedPeople}=photo;
  const objects=analysis?.objects??[];
  const people=objects.filter(o=>o.name==='person');
  const total=describedPeople?.total??people.reduce((sum,o)=>sum+(o.count??1),0);
  const clipped=describedPeople?.partial??people.reduce((sum,o)=>sum+(o.attributes?.includes('delvis')?o.count??1:0),0);
  const certain=!!describedPeople||!analysis?.uncertainPeople;
  const things=[...new Set(objects.map(o=>o.name).filter(n=>n&&n!=='person'&&n.length<=24))];
  const [main,other]=things;
  const subject=definite.get(main);
  const candidates:string[]=[];
  if(total>=3)candidates.push(subject?'Gänget vid '+subject:'En gruppbild');
  if(certain&&total>1){
    const who=number(total)+' personer';
    if(clipped)candidates.push(who+', varav '+number(clipped)+' syns delvis');
    candidates.push('Vi '+number(total));
  }
  if(clipped)candidates.push(total>=3?'Ett gäng där någon skymtar':'Någon syns bara till hälften');
  if(total&&main)candidates.push(main+' med '+(total===1?'en person':'folk'));
  if(main&&other)candidates.push(main+' och '+other+' på samma bild');
  if(things.includes('dator')&&things.includes('kopp'))candidates.push('Laptopen och en mugg');
  if(things.includes('hund')&&total)candidates.push('Någon med en vovve');
  if(analysis?.scene.some(t=>t==='berg'||t==='fjäll'))candidates.push('När vi var i bergen');
  if(analysis?.scene.some(t=>t==='strand'||t==='brygga'||t==='hav'||t==='sjö')){
    candidates.push('När vi hängde vid vattnet på kvällen','Vid vattnet');
  }
  if(things.some(n=>subjectTerms(n).includes('mat')))candidates.push('Något gott vi åt');
  for(const item of objects.slice(0,4)){
    if(item.name==='person')continue;
    const color=item.attributes?.find(c=>colors.has(c));
    if(color)candidates.push(color+' '+item.name);
    const colloquial=natural.get(item.name);
    if(colloquial)candidates.push(colloquial);
    if(['vänster','höger'].includes(item.locationInFrame??''))candidates.push(item.name+' till '+item.locationInFrame);
    candidates.push(item.name);
  }
  if(analysis?.tags.includes('mörk'))candidates.push('Den där mörka bilden utomhus','Mörk bild');
  if(analysis?.scene.length){
    candidates.push('Vid vattnet','Utomhus i solen',...analysis.scene.slice(0,3));
  }
  if(total)candidates.push(total>=3?'Gruppbild':total>1?'Flera personer':'Person');
  if(photo.ocrText||analysis?.visibleText)candidates.push('Läsbar text');
  const valid:string[]=[];
  for(const phrase of new Set(candidates)){
    if(phrase.length>65)continue;
    if(computeLexicalScores(phrase,[photo])[photo.localIdentifier]){
      valid.push(phrase[0].toLocaleUpperCase('sv-SE')+phrase.slice(1));
      if(valid.length===7)break;
    }
  }
  cache.set(photo,valid);
  return valid;
}

// Sample across the timeline, including the oldest photo. This bounds only
// the suggestion work. Search always receives the entire active scope.
export function libraryPhrasings(photos:IndexedAsset[]){
  const size=Math.min(photos.length,18);
  const rows:string[][]=[];
  const selected=new Set<string>();
  for(let i=0;i<size;i++){
    const row=photoPhrasings(photos[Math.floor(i*(photos.length-1)/Math.max(size-1,1))]);
    if(row.length)rows.push(row);
    if(row[0])selected.add(row[0]);
    if(selected.size>=5)break;
  }
  // Show how to ask for several subjects in one search only when the
  // library contains matching examples for both parts of the suggestion.
  const seen=new Set<string>();
  const pairs=[['hund','katt'],['bil','cykel'],['buss','tåg'],['sjö','hav'],['pizza','tårta']];
  for(const photo of photos){
    for(const obj of photo.analysis?.objects??[])seen.add(obj.name);
    for(const scene of photo.analysis?.scene??[])seen.add(scene);
    if(pairs.some(pair=>pair.every(term=>seen.has(term))))break;
  }
  const both=pairs.find(pair=>pair.every(term=>seen.has(term)));
  if(both){
    const words=both.join(' eller ');
    const example=words[0].toLocaleUpperCase('sv-SE')+words.slice(1);
    const list=[...selected];
    list.splice(1,0,example);
    selected.clear();
    for(const text of list.slice(0,5))selected.add(text);
  }
  for(const row of rows)for(const text of row){
    if(selected.size>=5)break;
    selected.add(text);
  }
  return [...selected];
}
