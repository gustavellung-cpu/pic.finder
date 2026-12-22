import assert from 'node:assert/strict';
import test from 'node:test';
import {computeLexicalScores,type IndexedAsset,type DetectedObject} from './picfinderEngine';

function pic(localIdentifier:string,objects:DetectedObject[],meta:Partial<IndexedAsset>={}):IndexedAsset{
  return {localIdentifier,title:'IMG_123',imageUrl:'',status:'indexed',creationDate:'2025-07-14',modificationDate:'',
    analysis:{objects,description:'',mediaType:'foto',tags:[],scene:[],relations:[]},...meta};
}
function item(name:string,color:string,locationInFrame='mitten',count=1,partial=false){
  return {name,count,attributes:partial?[color,'bildkant','delvis']:[color],locationInFrame};
}
const dog=pic('dog',[item('hund','brun')],{width:300,height:500,isFavorite:true,searchNotes:'Milo på stranden\nKvällspromenad i Visby'});
const cat=pic('cat',[item('katt','grå')],{width:500,height:300});
cat.analysis!.backgroundColors=['grön'];
const car=pic('car',[item('bil','svart')]);
const bus=pic('bus',[item('buss','blå'),item('person','blå','höger',1,true),item('person','svart','vänster',1,true),item('person','brun','vänster',2)]);
const library=[cat,car,dog,bus];
const ids=(q:string,items=library)=>Object.keys(computeLexicalScores(q,items)).sort();
function check(phrases:string[],expected:string[],items=library){
  for(const q of phrases)assert.deepEqual(ids(q,items),expected,q);
}
test('many ordinary descriptions retrieve the same picture without relying on filenames',()=>{
  check(['bruna vovven','visa alla mina foton där man ser en hund','mina favoriter med hundar',
    'stående bild på jycken','hund på stranden i Visby','Milo i juli 2025','Milo kvällspromenad',
    '”Milo på stranden”','pets without cats','sällskapsdjur utan katter','brown dog','djur i Visby'],['dog']);
  check(['”stranden kvällspromenad”','hund i augusti','bil med Milo','liggande hund','hund utan husdjur'],[]);
  check(['husdjuren','djur','pets'],['cat','dog']);
  check(['fordon','vehicles'],['bus','car']);
});
test('alternatives respect quotes, local negatives and per-branch constraints',()=>{
  check(['hund eller katt','brun hund eller grå katt','katt | Milo','dog or cat','katt utan hund eller hund utan katt'],['cat','dog']);
  check(['hund eller hund','katt med hund eller Milo'],['dog']);
  check(['hund och katt','röd hund eller grön katt','"hund eller katt"'],[]);
  const quoted=pic('phrase',[],{searchNotes:'Morgon eller kväll'});
  check(['"morgon eller kväll"'],['phrase'],[quoted]);
});
test('subject count, partial count, direction, categories and comparative language',()=>{
  check(['bussen med fyra människor','blå buss med minst tre personer','buss med högst fyra personer',
    'fler än tre personer','fyra personer varav två vid kanten','fyra personer varav två syns delvis',
    'två delvis synliga människor','personer som bara syns delvis','buss med tre personer till vänster',
    'four people and a blue bus','blått fordon','buss med folk','buss med människor vid bildkanten'],['bus']);
  check(['minst fem personer','buss med högst tre personer','buss med två personer till vänster',
    'tre personer varav två vid kanten','fyra personer varav tre vid kanten','fyra delvis synliga människor',
    'buss med fem människor','fordon med fem personer','två personer till höger','personbil med folk'],[]);
});
test('colours, counts and relations stay on the described subject',()=>{
  const mixed=pic('mixed',[item('bil','röd','vänster'),item('bil','blå','höger'),item('hund','svart')]);
  const pair=pic('pair',[item('bil','röd','vänster',2),item('hund','svart')]);
  for(const a of [mixed,pair])a.analysis!.relations=['bil till vänster om hund','hund till höger om bil'];
  check(['två röda bilar','minst två röda bilar','två röda bilar till vänster om en svart hund'],['pair'],[mixed,pair]);
  check(['exakt en röd bil','blå bil till höger','röd bil och blå bil'],['mixed'],[mixed,pair]);
  check(['svart hund till vänster om röd bil','svart bil med röd hund','röd bil till höger','svartvit hund'],[],[mixed,pair]);
  check(['grå kisse med grön bakgrund','grå katt mot en grön bakgrund','grey cat with green background'],['cat']);
  check(['grön katt','grå katt med grå bakgrund','grön bil','katt som är grön'],[]);
});
test('do not read a person, a cat, or a car into unrelated Swedish words',()=>{
  check(['person','katt','bil'],[],[pic('unrelated',[],{title:'personnummer skatt bildkamera'})]);
});
test('group descriptions, shorthand and negated colours do not mix subjects',()=>{
  check(['en grupp personer med en buss','flera människor','buss med 4 pers','4st personer','fyra stycken människor',
    'fyra personer varav två bara syns delvis'],['bus']);
  check(['en ensam person','ett par personer','buss utan blå personer'],[]);
  const a=pic('x',[item('bil','blå'),item('hund','röd')]);
  const b=pic('y',[item('bil','röd'),item('hund','blå')]);
  check(['hund utan röd bil','utan en blå hund','dog without a red car'],['x'],[a,b]);
  check(['hund utan blå bil','utan en röd hund'],['y'],[a,b]);
});
test('a saved user description can correct a subjective colour estimate',()=>{
  const marked={...cat,searchNotes:'Svart katt på bryggan'};
  check(['svart katt på bryggan','svarta katter'],['cat'],[marked]);
  check(['vit katt','hund på bryggan'],[],[marked]);
});

test('orange is a Swedish colour and fruit searches need evidence of the fruit',()=>{
  const painted=pic('orange-car',[item('bil','orange')]);
  const fruit=pic('fruit',[item('apelsin','gul')]);
  check(['orange bil','orange'],['orange-car'],[painted,fruit]);
  check(['apelsin','apelsiner'],['fruit'],[painted,fruit]);
  check(['apelsin och bil'],[],[painted,fruit]);
});
test('bicycles and motorcycles are distinct in positives, plurals and exclusions',()=>{
  const vehicles=[pic('mc',[item('motorcykel','svart')]),pic('bike',[item('cykel','svart')])];
  check(['cykel','cyklar','cykeln','bike','bicycle','cykel utan motorcykel'],['bike'],vehicles);
  check(['motorcyklar','motorcykel utan cykel'],['mc'],vehicles);
});
test('manual count corrections are limited to unqualified counts of the same subject',()=>{
  const meeting=pic('meeting',[item('person','blå','vänster',2,true)],{searchNotes:'Fyra personer runt ett bord'});
  check(['fyra personer','4 människor','minst tre personer','två delvis synliga personer'],['meeting'],[meeting]);
  check(['två personer','fyra delvis synliga personer','fyra personer till vänster','fyra blå personer'],[],[meeting]);
  for(const note of ['fyra hundar','minst fyra personer','fyra delvis synliga personer','fyra personer\ntre personer']){
    check(['fyra personer'],[],[{...meeting,searchNotes:note}]);
  }
});
test('counts and location references survive different descriptions of the original edge',()=>{
  check(['delar av personer vid bildkanten','fyra personer varav två vid bildens kant'],['bus']);
  check(['fyra personer varav en syns delvis'],[]);
});

test('conversational introductions keep subjects, exclusions, colours and partial counts',()=>{
  check(['Jag letar efter foton där både buss och människor finns med på samma bild',
    'Kan du plocka fram bilder som har en blå buss samt personer',
    'Jag skulle vilja se fotografier med såväl en buss som folk',
    'Ta fram bilder där fyra personer och bussen syns ihop',
    'Buss med fyra personer av vilka två bara syns till viss del',
    'Fyra personer varav två av dem syns bara delvis'],['bus']);
  check(['Buss med fyra personer av vilka tre bara syns till viss del',
    'Leta fram bilder som har en röd buss och personer',
    'Jag letar efter bilder med buss samt katt på samma bild',
    'Plocka fram foton med en buss utan människor'],[]);
});
test('inflected secondary objects must be present in the same picture',()=>{
  const office=pic('office',[item('bord','vit'),item('stol','grön'),item('mobiltelefon','svart')]);
  const hall=pic('hall',[item('stol','grön'),item('boll','vit')]);
  check(['Stolarna och bordet','stol samt mobilen','bord och mobiltelefoner'],['office'],[office,hall]);
  check(['stolen och bollen'],['hall'],[office,hall]);
  check(['stolen och bollen samt bordet','stolar utan telefoner och bord'],[],[office,hall]);
});
