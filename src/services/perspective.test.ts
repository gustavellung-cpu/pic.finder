import test from 'node:test';
import assert from 'node:assert/strict';
import {neutral,rink} from '../../tools/perspective-fixtures.ts';
import {descriptionBody} from './photoCandidates.ts';
import {computeLexicalScores,type IndexedAsset} from './picfinderEngine.ts';
import {describeDevicePhoto} from './deviceVision.ts';
import {isSearchIntent,isBroadDescription,describedPeople,validSearchBody,SHORTLIST_SIZE,RANK_BYTES,
  type SearchIntent,type BroadDescription} from './photoDescriptions.ts';
import {consistentMatch,photoFeatures,PerspectiveIndex,fitRankRequest} from './perspectiveIndex.ts';
import {LibrarySelector} from './photoSelection.ts';

const intent:SearchIntent={summary_sv:'Fartfylld vintersport',concepts:[
  {clue:'vintersport',alternatives:['ishockey','isklubb','skridskor','skridskoåkning']}],
  excluded_terms:[],text_search:false};
const strings=(length:number)=>Array.from({length},(_,i)=>'Unik sökfras '+i);

test('v3 requires nine perspectives and an ID, tight bounds and distinct non-empty language',()=>{
  const doc=rink('id');
  assert.equal(Object.keys(doc).length,10);
  assert.ok(isBroadDescription(doc,'id'));
  assert.equal(isBroadDescription({...doc},'other'),false);
  assert.ok(!isBroadDescription({...doc,file:'file://secret'}));
  for (const key of Object.keys(doc))assert.ok(!isBroadDescription({...doc,[key]:null}));
  for(const [field,min,max] of [['everyday_user_phrasings_sv',10,15],['conceptual_associations_and_synonyms',40,60]] as const){
    for(const n of [min-1,min,max,max+1])
      assert.equal(isBroadDescription({...doc,[field]:strings(n)}),n>=min&&n<=max);
    assert.ok(!isBroadDescription({...doc,[field]:[...strings(min),' UNIK   sökfras 1! ']}));
    assert.ok(!isBroadDescription({...doc,[field]:[...strings(min),'   ']}));
  }
  assert.ok(!isBroadDescription({...doc,visible_text_ocr:'x'.repeat(16001)}));
  assert.ok(isSearchIntent(intent));
  assert.ok(!isSearchIntent({...intent,terms:['a']}));
  assert.ok(!isSearchIntent({...intent,concepts:[{clue:'x',alternatives:strings(7)}]}));
  assert.ok(!isSearchIntent({...intent,concepts:Array(13).fill(intent.concepts[0])}));
});

test('each field retrieves an otherwise invisible late record against more than 56 lookalikes',()=>{
  const index=new PerspectiveIndex();
  const ids=strings(240).map((_,i)=>'d'+i);
  for(const id of ids)index.put(photoFeatures(neutral(id)));
  const target=neutral('target');
  ids.splice(179,0,'target');
  for(const key of Object.keys(target).filter(k=>k!=='image_id') as (keyof BroadDescription)[]){
    const old=target[key], term='smultronställe';
    const value=typeof old==='string'?term:[...old,term];
    index.put(photoFeatures({...target,[key]:value}));
    assert.equal(index.candidates(term,ids).ids[0],'target',key);
    assert.equal(index.candidates(term,['d3','d8']).indexed,2);
  }
  index.put(photoFeatures(rink('target')));
  for(const q of ['skridskro','på isen','hockyklubba','group picture of four people','ett gäng personer',
    'four people with two partially visible','jag var på isen','den där bilden från ishallen']){
    assert.equal(index.candidates(q,ids).ids[0],'target',q);
  }
  assert.equal(index.candidates('äventyret',ids,intent).ids[0],'target');
  index.remove('target');
  assert.equal(index.size,240);
  assert.ok(!index.candidates('skridskro',ids).ids.includes('target'));
  index.put(photoFeatures(neutral('target')));
  const tied=index.candidates('ingenledtråd',ids).ids.slice(0,SHORTLIST_SIZE);
  assert.equal(new Set(tied).size,SHORTLIST_SIZE);
  assert.equal(tied[0],ids[0]);
  assert.equal(tied.at(-1),ids.at(-1));
});

test('literal detail beats speculation, quoted OCR must be consecutive, real negatives are downweighted',()=>{
  const index=new PerspectiveIndex();
  const put=(doc:BroadDescription)=>index.put(photoFeatures(doc));
  put(neutral('words',{conceptual_associations_and_synonyms:[...strings(40),'eldfluga','selfie']}));
  put(neutral('actual',{objects_colors_and_micro_details:'En eldfluga på glaset.'}));
  put(neutral('portrait',{literal_description_sv:'En selfie med en eldfluga.'}));
  const ids=['words','portrait','actual'];
  assert.equal(index.candidates('eldfluga inte selfie',ids).ids[0],'actual');
  assert.ok(consistentMatch('inte selfie',neutral('s',{conceptual_associations_and_synonyms:[...strings(40),'selfie']})));
  assert.ok(!consistentMatch('inte selfie',neutral('s',{literal_description_sv:'En spegelselfie.'})));
  assert.ok(!consistentMatch('not a selfie',neutral('s',{literal_description_en:'A selfie by a window.'})));
  for(const [id,ocr] of [['reverse','1234 ICA'],['gap','ICA text 1234'],['right','ICA\n1234'],['fragment','ICA 12345']]){
    const doc=neutral(id,{visible_text_ocr:ocr});
    put(doc);ids.push(id);
    assert.equal(consistentMatch('"ICA 1234"',doc),id==='right');
  }
  assert.equal(index.candidates('"ICA 1234"',ids).ids[0],'right');
});

test('a high model score cannot overrule numeric totals, group minimums, or a partial subset',()=>{
  const four=rink('four'),two=neutral('two',{people_appearance_and_actions:'2 personer totalt, varav 1 delvis synlig.'});
  for(const phrase of ['fyra personer varav två bara syns delvis','grupp bild på ett gäng personer',
    'gruppfoto med fyra personer','minst 4 personer','2 delvis synliga personer','4 personer varav 2 vid bildkanten']){
    assert.ok(consistentMatch(phrase,four),phrase);
    assert.ok(!consistentMatch(phrase,two),phrase);
  }
  for(const phrase of ['tre personer','4 personer varav 3 syns delvis','högst 3 personer','2 personer eller 3 personer'])
    assert.ok(!consistentMatch(phrase,four),phrase);
  assert.ok(consistentMatch('tre personer eller fyra personer',four));
  assert.ok(consistentMatch('2 personer',two));
  assert.ok(!consistentMatch('en delvis synlig person',neutral('none')));
  assert.equal(describedPeople(neutral('d',{people_appearance_and_actions:'Osäkert antal. Minst tre.',visible_text_ocr:'99'})),undefined);
});

test('small libraries travel intact, oversized descriptions require a bounded selection, no scope escapes',async()=>{
  const selector=new LibrarySelector(),signal=new AbortController();
  const docs=new Map([['a',rink('a')],['b',neutral('b')],['c',neutral('c')]]);
  let result=await selector.select('hockey',['a','c','unknown'],docs,intent,signal.signal);
  assert.deepEqual(result.descriptions,[docs.get('a'),docs.get('c')]);
  const large=new Map(strings(120).map((_,i)=>{
    const id='id'+i;
    return [id,neutral(id,{visible_text_ocr:'å'.repeat(16000)})];
  }));
  large.set('late',rink('late'));
  result=await selector.select('ishockey',[...large.keys()],large,intent,signal.signal);
  const selected=result.descriptions;
  assert.equal(result.indexed,121);
  assert.equal(selected[0].image_id,'late');
  assert.ok(selected.length<SHORTLIST_SIZE&&selected.length>1);
  assert.ok(Buffer.byteLength(JSON.stringify(selected))<=RANK_BYTES);
  assert.ok(validSearchBody({query:'ishockey',descriptions:selected},3));
  assert.ok(!validSearchBody({query:'ishockey',descriptions:[...selected,selected[0]]},3));
  assert.equal(fitRankRequest(['b','missing','a'],docs).length,2);
  signal.abort();
  await assert.rejects(selector.select('hockey',['a'],docs,intent,signal.signal),{name:'AbortError'});
  selector.dispose();
});

const asset=(id:string,fields:Partial<IndexedAsset>={}):IndexedAsset=>({
  localIdentifier:id,title:'Foto',imageUrl:'',creationDate:'2025-01-01',modificationDate:'',status:'indexed',...fields
});
const local=(id:string,sources:string[],scene:string[]=[],tags:string[]=[])=>asset(id,{analysis:{
  objects:sources.map(name=>({name})),description:'',mediaType:'foto',tags,scene,relations:[],
}});
test('memory phrases work offline while props, dates, colours and associative vocabulary are not facts',()=>{
  const d=rink('ice');
  const docs=[
    local('snack',['pizza']),local('dinnerware',['gaffel','tallrik']),local('icecream',['glass']),
    local('beach',[],['strand'],['mörk','kväll']),local('home',['stol'],[],['mörk']),
    local('shirt',['person'],['strand'],['svart']),local('sun',[],['sjö'],['solsken']),
    asset('ice',{descriptionText:descriptionBody(d),describedPeople:describedPeople(d),
      everydayPhrases:d.everyday_user_phrasings_sv}),
    asset('receipt',{ocrText:'Kvitto 4701'}),asset('selfie',{descriptionText:'En spegelselfie inomhus'}),
  ];
  for(const [query,id] of [
    ['något gott vi åt','snack'],['det där vi käkade','snack'],['something good we ate','snack'],
    ['den där mörka bilden utomhus','beach'],['när vi hängde vid vattnet på kvällen','beach'],
    ['utomhus i solen','sun'],['när jag var på isen','ice'],['vi fyra vid målet','ice'],
    ['fyra personer varav två syns delvis','ice'],['kvitto eller viktig text','receipt'],
    ['"Kvitto 4701"','receipt'],['skymning inomhus',''],['vattenflaska',''],['inomhus inte selfie','ice'],
  ])assert.deepEqual(Object.keys(computeLexicalScores(query,docs)),id?[id]:[],query);
});

test('low exposure adds a searchable visual quality without claiming the hour or weather',()=>{
  for(const [level,dark] of [[30,true],[128,false],[215,false]] as const){
    const data=new Uint8ClampedArray(4*32*32).fill(level);
    for(let i=3;i<data.length;i+=4)data[i]=255;
    const analysis=describeDevicePhoto({data,width:32,height:32},[]);
    assert.equal(analysis.tags.includes('mörk'),dark);
    assert.ok(!analysis.tags.some(t=>['utomhus','natt','kväll','sol'].includes(t)));
  }
});
