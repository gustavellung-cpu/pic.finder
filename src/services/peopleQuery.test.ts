import assert from 'node:assert/strict';
import test from 'node:test';
import {computeLexicalScores,type IndexedAsset,type DetectedObject} from './picfinderEngine';
import {smartAlbums} from './smartAlbums';

function people(id:string,total:number,cut=0,...things:DetectedObject[]):IndexedAsset{
  const subjects=Array.from({length:total},(_,i)=>({name:'person',count:1,
    attributes:i<cut?['delvis','bildkant']:[],locationInFrame:i===0?'vänster':i===1?'höger':'mitten'}));
  return {localIdentifier:id,title:'IMG_0042',imageUrl:'',creationDate:'2025-07-14',
    modificationDate:'',status:'indexed',analysis:{description:'',mediaType:'foto',tags:[],
      scene:[],relations:[],objects:[...subjects,...things]}};
}
const bus={name:'buss',attributes:['blå'],count:1},dog={name:'hund',count:1};
const group=people('four',4,2,bus,dog);
const six=people('six',6,1,bus);
const three=people('three',3,0,dog);
const duo=people('two',2,1,bus);
const cat=people('cat',0,0,{name:'katt',count:4});
const solo=people('solo',1,0,{name:'buss',attributes:['röd'],count:4});
const print={...people('text',0),title:'Personnummer 4 gänget',ocrText:'4 personer gruppbild 5'};
const library=[cat,solo,duo,three,group,six,print];
function expect(phrases:string[],want:string[],photos=library){
  for(const q of phrases)assert.deepEqual(Object.keys(computeLexicalScores(q,photos)).sort(),[...want].sort(),q);
}

test('group photos, an unspecified crowd and an exact head count are distinct',()=>{
  expect(['grupp bild på ett gäng personer','ett gäng personer','gruppbild','gruppfoto',
    'bilder på hela gänget','Visa mig alla gruppbilder','gruppfoton med människor',
    'bilder på ett gäng som står tillsammans','en bild på ett gäng folk','group photo'],['three','four','six']);
  expect(['4 personer','visa mina foton på oss fyra','vi fyra','en grupp om fyra personer',
    'gruppfoto med fyra personer','en gruppbild på 4 pers','gruppbild av oss fyra',
    'ett gäng på 4','ett gäng med 4 personer','ett sällskap på fyra','fyra stycken människor',
    'grupp bild på ett gäng på fyra','kvartett','group of four people','group photo of four people'],['four']);
  expect(['flera personer','ett par eller flera personer','en grupp personer'],['two','three','four','six']);
  expect(['en grupp på minst 5 personer','ett gäng på sex personer'],['six']);
  expect(['mellan tre och fem personer','between three and five people'],['three','four']);
  expect(['gruppfoto med fem personer','exakt fem personer','en grupp på fyra katter med människor'],[]);
});
test('descriptions keep other subjects, exclusions, dates and colours on a single image',()=>{
  expect(['gruppbild vid en blå buss med hund','bilder från juli med gänget och en hund och en buss',
    'en grupp om fyra vid bussen','ett gäng människor med en hund framför en buss',
    'personer vid bussen med en hund','gruppfoto på fyra personer med en blå buss utan katt'],
    ['four'],library.map(a=>a===group?{...a,analysis:{...a.analysis!,relations:['hund framför buss']}}:a));
  expect(['gruppbild vid en blå buss utan hund','ett gäng vid bussen utan hundar'],['six']);
  expect(['gruppfoto med en röd buss','gruppbild på fyra personer med en katt',
    'gänget och en buss i juni','gruppbild med fem personer eller fyra personer utan hund',
    'fyra personer med en hund bakom en buss'],[]);
  expect(['"4 personer"','"gruppbild"'],['text']);
  expect(['en grupp på fyra katter','ett gäng katter'],['cat']);
});
test('a subset never overwrites the full count and a clipped person is not counted twice',()=>{
  expect(['fyra personer, varav två bara syns delvis','4 personer där två av dem bara syns till hälften',
    'fyra personer där två är avklippta','gruppbild med 4 personer varav minst en är delvis skymd',
    'fyra personer varav två vid bildens kant','två delvis synliga människor',
    'två personer som bara syns till hälften','delar av två personer','fyra personer där någon syns delvis',
    'gruppfoto på fyra personer med två som bara delvis syns','fyra personer där två är delvis utanför bilden'],
    ['four']);
  expect(['ett gäng där någon bara syns delvis','gruppbild där minst en person är delvis synlig',
    'gruppbilder med någon vid bildkanten','gruppfoto med personer som bara syns delvis'],['four','six']);
  expect(['fyra personer varav en bara syns delvis','fyra personer med tre delvis synliga',
    'tre personer varav två skymtar','ett gäng med tre delvis synliga personer',
    'gruppbild med fyra personer utan buss','fyra delvis synliga personer'],[]);
});
test('groups handle missing metadata, manual corrections and misleading OCR',()=>{
  const edited={...solo,searchNotes:'Fyra personer vid bussen'};
  const partial={...people('unknown',0),descriptionText:'Personer i bilden. Klockan visar 4.',
    analysis:{...solo.analysis!,objects:[{name:'person'}]}};
  expect(['gruppbild','ett gäng på fyra','4 personer'],['solo'],[edited,partial,print]);
  expect(['fyra personer varav två delvis syns'],[],[edited,partial,print]);
  const albums=smartAlbums(library);
  assert.deepEqual(albums.get('Gruppbilder')?.map(p=>p.localIdentifier),['three','four','six']);
});
