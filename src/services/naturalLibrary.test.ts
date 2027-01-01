import test from 'node:test';
import assert from 'node:assert/strict';
import {computeLexicalScores,type IndexedAsset,type DetectedObject} from './picfinderEngine';
import {libraryQuery} from './memoryLanguage';
import {localExplanations} from './localExplanations';
import {libraryPhrasings,photoPhrasings} from './photoPhrasings';
import {consistentMatch} from './perspectiveIndex';
import {categories} from './photoVocabulary';
import {PreviewIndex} from './previewIndex';
import {rink} from '../../tools/perspective-fixtures';

function item(id:string,objects:DetectedObject[]=[],scene:string[]=[]):IndexedAsset{
  return {localIdentifier:id,title:'Bild',status:'indexed',imageUrl:'',creationDate:'2025-01-03',
    modificationDate:'',analysis:{description:'',mediaType:'foto',tags:[],scene,relations:[],objects}};
}
function crowd(id:string,total:number,partial:number){
  return item(id,[{name:'buss',attributes:['blå'],count:1},
    {name:'person',count:total-partial},
    ...(partial?[{name:'person',count:partial,attributes:['delvis','bildkant']}]:[])]);
}
const bus=crowd('four',4,2);
const other=crowd('five',5,0);
const pet=item('dog',[{name:'hund',count:1,attributes:['brun']}]);
const cat=item('cat',[{name:'katt',count:1,attributes:['grå']}]);
const pair=item('pair',[{name:'hund',count:1},{name:'person',count:1}]);
const computer=item('laptop',[{name:'dator',count:1,attributes:['blå']},{name:'kopp',attributes:['gul']}]);
const nature=item('hill',[],['berg','dalgång']);
const set=[bus,other,pet,cat,pair,computer,nature];
function check(phrases:string[],ids:string[],all=set){
  for(const q of phrases)assert.deepEqual(Object.keys(computeLexicalScores(libraryQuery(q).text,all)).sort(),[...ids].sort(),q);
}

test('library scope is explicit, preserves quotes and never confuses a location with a command',()=>{
  for(const q of ['Hela biblioteket','alla bilder','visa alla mina foton','alla bilder på min iPhone','all my photos','hela mitt bildbibliotek'])
    assert.deepEqual(libraryQuery(q),{all:true,text:''},q);
  for(const q of ['sök bland alla mina bilder efter hund','ta fram alla foton av hund','hund i min kamerarulle',
    'kan du ta fram alla bilder i biblioteket på hund','leta i mitt galleri efter hund','alla bilder på hund','sök igenom hela mitt bibliotek efter hund','hund i hela biblioteket',
    'Sök i hela biblioteket efter hund','hela kamerarullen: hund','alla bilder med hund','sök i mitt bildbibliotek efter hund'])
    assert.deepEqual(libraryQuery(q),{all:true,text:'hund'},q);
  for(const q of ['biblioteket','vi var i biblioteket','"hela biblioteket"','bussen utan hund','"hund i hela biblioteket"'])
    assert.deepEqual(libraryQuery(q),{all:false,text:q},q);
  assert.deepEqual(libraryQuery('Sök i hela biblioteket efter "ICA 994" utan person'),{all:true,text:'"ICA 994" utan person'});
  check(['fotot i biblioteket'],['book'],[...set,item('book',[],['biblioteket'])]);
});

test('different remembered scenes find the same picture while other groups remain separate',()=>{
  check(['alla fyra på samma kort','bussbilden med oss fyra','den med fyra pers och en blå buss',
    'the one with four people and a blue bus','blå bus med four people','när vi var fyra vid en buss',
    'fyra stycken varav två skymtar','vi var fyra men bara två syns helt','fyra kompisar varav två kom inte med helt',
    'gruppkortet där inte alla kom med helt','två som inte kom med helt','någon som bara syns lite i bildkanten',
    'hitta alla kort som det är fyra personer på','kort på flera personer där man bara ser en del av två personer'],['four']);
  check(['sök i hela biblioteket efter gruppbilder','hela gänget vid bussen','vi som står vid bussen',
    'typ en gruppbild med bussen','när vi alla var samlade vid bussen','bild på oss allihop vid bussen',
    'the group pic by the bus','sök igenom hela mitt bibliotek efter gruppbilder'],['four','five']);
  check(['vårt gäng på tre vid bussen','fyra personer där tre delvis syns','fyra kompisar utan buss',
    'vi var fyra men bara en syns helt','två pers med en hund','gruppbild med folk, inte en buss'],[]);
});

test('pet names, device slang, scenery and negation are anchored to the detected subjects',()=>{
  check(['ett kort på min grå kisse','finns det nån bild på kissen','kort på vår katt','the one with a grey cat'],['cat']);
  check(['hitta vovven åt mig','hunden jag tog kort på','den när jag fotade min hund','show me the one with my dog'],['dog','pair']);
  check(['vår hund men inga personer','en hund utan något folk','hunden där ingen person är med','hundfoto utan människor'],['dog']);
  check(['någon med en jycke'],['pair']);
  check(['vovven alternativt kissen','antingen hund eller katt','dog or cat','hund elr katt'],['cat','dog','pair']);
  check(['laptopen och en mugg','det var en mugg och en dator','a laptop with a yellow mug','dator ihop med kaffekoppen'],['laptop']);
  check(['när vi var i bergen','uppe i fjällen','ett bergslandskap','landskap med berg','fotot från fjällen'],['hill']);
  check(['en gul laptop och en blå kopp','katt och hund','hund men ingen hund','mina två vovvar',
    'foton med katt i skogen','hund framför katt','"fyra personer"'],[]);
});

test('known counts override incidental people text, including a recorded zero',()=>{
  const zero={...pet,descriptionText:'0 personer totalt, varav 0 delvis synliga.',describedPeople:{total:0,partial:0}};
  const two={...pet,localIdentifier:'together',descriptionText:'2 personer totalt, varav 1 delvis synlig.',describedPeople:{total:2,partial:1}};
  check(['hund men inga personer','hund utan person'],['dog'],[zero,two]);
  check(['hund och minst två personer'],['together'],[zero,two]);
  assert.equal(consistentMatch('isrink utan människor',rink('a')),false);
  assert.equal(consistentMatch('vi var fyra men bara två syns helt',rink('a')),true);
  assert.equal(consistentMatch('vi var fyra men bara en syns helt',rink('a')),false);
  assert.equal(consistentMatch('skridskor, men inga personer',rink('a',{people_appearance_and_actions:'0 personer totalt, varav 0 delvis synliga.'})),true);
});

test('suggestions are searchable across all records, do not reveal OCR or notes, and respect uncertain totals',()=>{
  const privatePhoto={...bus,ocrText:'Dokumentnummer 121314',searchNotes:'privat anteckning',personOrPet:'Mitt namn'};
  const uncertain={...bus,analysis:{...bus.analysis!,uncertainPeople:true}};
  assert.ok(!photoPhrasings(uncertain).some(q=>/fyra|4/u.test(q)));
  for(const a of [...set,privatePhoto,uncertain]){
    const options=photoPhrasings(a);
    assert.ok(options.length>=2&&options.length<=7,a.localIdentifier);
    assert.doesNotMatch(options.join(' '),/121314|privat|Mitt namn/iu);
    for(const q of options)assert.ok(computeLexicalScores(q,[a])[a.localIdentifier],q);
  }
  assert.ok(libraryPhrasings(set).includes('Hund eller katt'));
  assert.ok(!libraryPhrasings([cat]).includes('Hund eller katt'));
  const photos=Array.from({length:420},(_,n)=>item('photo'+n)).concat(bus);
  assert.ok(libraryPhrasings(photos).includes('Gänget vid bussen'));
  check(['vi fyra','bild med ett gäng personer','två av oss är bara med till hälften'],['four'],photos);
});
test('the preview is a lossless filter for counts, phrases, synonyms, muted colors and scoped updates',()=>{
  const marked={...cat,searchNotes:'En kaffekopp och två katter\nMorgonpromenad med Felix',ocrText:'ICA NÄRA\n149 kr'};
  const story={...computer,everydayPhrases:['När vi satt och pluggade med en läsk'],isFavorite:true};
  const shots=[pet,marked,bus,other,story,pair,nature];
  const index=new PreviewIndex();
  for(const a of shots)index.put(a);
  const queries=['alla fyra på samma kort','vovven','höga berg','katt med kaffekoppen','kopp','fyra stycken varav två skymtar',
    'två katter','ingen person','hund utan personer','minus','"ICA NÄRA"','"ICA NÄRA" utan person','text 149',
    'minst 3 personer','svart hund eller blå buss','inte röd buss','utan en gul kopp','grupp utan en blå buss',
    'morgonpromenad','sök efter min katt','favorit','januari 2025','skog eller djur','människor i bussen',
    'när vi satt och pluggade med en läsk','vår hund','mugg','något som saknas'];
  const parity=()=>{
    assert.equal(index.size,shots.length);
    for(const text of queries)assert.deepEqual(index.search(text),computeLexicalScores(text,shots),text);
  };
  parity();
  assert.ok(index.search('när vi satt och pluggade med en läsk').laptop);
  index.remove('four');
  shots.splice(shots.indexOf(bus),1);
  parity();
  index.put(cat);shots[shots.indexOf(marked)]=cat;
  index.put(computer);shots[shots.indexOf(story)]=computer;
  parity();
  assert.deepEqual(index.search('"ICA NÄRA"'),{});
  assert.deepEqual(index.search('när vi satt och pluggade med en läsk'),{});
  for(const a of shots)index.remove(a.localIdentifier);
  assert.equal(index.size,0);
  assert.deepEqual(index.search('hund eller katt'),{});
});

test('spoken noun forms resolve to the right object across all local detector categories',()=>{
  const forms=new Map([
    ['person','personen personer personerna'],
    ['cykel','cykeln cyklar cyklarna'],
    ['bil','bilen bilar bilarna'],
    ['motorcykel','motorcykeln motorcyklar motorcyklarna'],
    ['flygplan','flygplanet flygplanen'],
    ['buss','bussen bussar bussarna'],
    ['tåg','tåget tågen'],
    ['lastbil','lastbilen lastbilar lastbilarna'],
    ['båt','båten båtar båtarna'],
    ['trafikljus','trafikljuset trafikljusen rödljuset'],
    ['brandpost','brandposten brandposter brandposterna'],
    ['stoppskylt','stoppskylten stoppskyltar stoppskyltarna'],
    ['parkeringsautomat','parkeringsautomaten parkeringsautomater parkeringsautomaterna'],
    ['bänk','bänken bänkar bänkarna'],
    ['fågel','fågeln fåglar fåglarna'],
    ['katt','katten katter katterna'],
    ['hund','hunden hundar hundarna'],
    ['häst','hästen hästar hästarna'],
    ['får','fåret fåren'],
    ['ko','kon kor korna'],
    ['elefant','elefanten elefanter elefanterna'],
    ['björn','björnen björnar björnarna'],
    ['zebra','zebran zebror zebrorna'],
    ['giraff','giraffen giraffer girafferna'],
    ['ryggsäck','ryggsäcken ryggsäckar ryggsäckarna'],
    ['paraply','paraplyet paraplyer paraplyerna'],
    ['handväska','handväskan handväskor handväskorna'],
    ['slips','slipsen slipsar slipsarna'],
    ['resväska','resväskan resväskor resväskorna'],
    ['frisbee','frisbeen frisbeear frisbeerna'],
    ['skidor','skidorna skida skidan'],
    ['snowboard','snowboarden snowboards'],
    ['boll','bollen bollar bollarna'],
    ['drake','draken drakar drakarna'],
    ['basebollträ','basebollträt basebollträn basebollträet'],
    ['basebollhandske','basebollhandsken basebollhandskar basebollhandskarna'],
    ['skateboard','skateboarden skateboards rullbräda'],
    ['surfbräda','surfbrädan surfbrädor surfbrädorna'],
    ['tennisracket','tennisracketen tennisracketar tennisracketarna'],
    ['flaska','flaskan flaskor flaskorna'],
    ['vinglas','vinglaset vinglasen'],
    ['kopp','koppen koppar kopparna'],
    ['gaffel','gaffeln gafflar gafflarna'],
    ['kniv','kniven knivar knivarna'],
    ['sked','skeden skedar skedarna'],
    ['skål','skålen skålar skålarna'],
    ['banan','bananen bananer bananerna'],
    ['äpple','äpplet äpplen äpplena'],
    ['smörgås','smörgåsen smörgåsar smörgåsarna'],
    ['apelsin','apelsinen apelsiner apelsinerna'],
    ['broccoli','broccolin'],
    ['morot','moroten morötter morötterna'],
    ['varmkorv','varmkorven varmkorvar varmkorvarna'],
    ['pizza','pizzan pizzor pizzorna'],
    ['munk','munken munkar munkarna'],
    ['tårta','tårtan tårtor tårtorna'],
    ['stol','stolen stolar stolarna'],
    ['soffa','soffan soffor sofforna'],
    ['krukväxt','krukväxten krukväxter krukväxterna'],
    ['säng','sängen sängar sängarna'],
    ['bord','bordet borden'],
    ['toalett','toaletten toaletter toaletterna'],
    ['tv','tvn teven teve'],
    ['dator','datorn datorer datorerna'],
    ['datormus','datormusen datormöss datormössen'],
    ['fjärrkontroll','fjärrkontrollen fjärrkontroller fjärrkontrollerna'],
    ['tangentbord','tangentbordet tangentborden'],
    ['mobiltelefon','mobiltelefonen mobiler mobiltelefonerna'],
    ['mikrovågsugn','mikrovågsugnen mikron mikro'],
    ['ugn','ugnen ugnar ugnarna'],
    ['brödrost','brödrosten brödrostar brödrostarna'],
    ['diskho','diskhon diskhoar diskhoarna'],
    ['kylskåp','kylskåpet kylskåpen kylen'],
    ['bok','boken böcker böckerna'],
    ['klocka','klockan klockor klockorna'],
    ['vas','vasen vaser vaserna'],
    ['sax','saxen saxar saxarna'],
    ['nalle','nallen nallar nallarna'],
    ['hårtork','hårtorken hårtorkar hårtorkarna'],
    ['tandborste','tandborsten tandborstar tandborstarna'],
  ]);
  assert.deepEqual([...forms.keys()].sort(),Object.values(categories).sort());
  const singletons=[...forms.keys()].map(name=>item(name,[{name,count:1}]));
  const index=new PreviewIndex();
  for(const a of singletons)index.put(a);
  for(const [name,variants] of forms)for(const variant of [name,...variants.split(' ')]){
    const q='bild på '+variant;
    const scores=computeLexicalScores(q,singletons);
    assert.deepEqual(Object.keys(scores),[name],q);
    assert.deepEqual(index.search(q),scores,q);
  }
});
test('casual recollections separate total head counts from clipped subjects and negation',()=>{
  const whole=crowd('whole',2,0),one=crowd('one',4,1),two=crowd('two',5,2);
  const album=[...set,whole,one,two];
  check(['två av personerna syns inte helt','bara halva kroppen på två av personerna',
    '2st syns lite i kanten','två halva personer','två som bara syns lite'],['four','two'],album);
  check(['nån skymtar i kanten','någon kom bara med till hälften','bilder där inte hela personen syns',
    'gruppbild med nån som är avklippt','hela gänget och någon syns bara i ena kanten',
    'bild på gänget där nån bara syns lite','någon är klippt i kanten'],['four','one','two'],album);
  check(['bild när vi är 4 st tillsammans','när vi va 4 pers','fyra stycken som är med på kortet',
    'ta fram mina bilder där vi är 4 st i en grupp','alla vi fyra på ett kort'],['four','one'],album);
  check(['hund utan nån person','vovven när det inte är några personer med','hund där ingen är med',
    'hund utan att några människor syns','hunden och inga människor alls'],['dog']);
  check(['visar vovven / kissen','hund och/eller katt','dog and/or cat'],['dog','cat','pair']);
  check(['"hund / katt"','"hund och/eller katt"','"två av personerna syns inte helt"'],[]);
  check(['bild med en person vid bildkanten'],['one'],album);
  check(['en person med en hund'],['pair'],album);
  check(['vi är fyra varav tre syns delvis'],[],album);
});

test('ordinary speech preserves a scene or subject outside the command words',()=>{
  check(['sök bland alla mina bilder efter hundar','var är det där kortet på vovven',
    'pics of the dog','en sån där hundbild','nåt kort på vovven','alla bilder jag har på hunden',
    'hitta alla foton av min hund i min kamerarulle'],['dog','pair']);
  check(['ett kompisgäng tillsammans','fotot där hela gänget var med','folket vid bussen',
    'vårat gäng på bild','allt med minst 3 pers'],['four','five']);
  check(['vovven utan en blå buss'],['dog','pair']);
  check(['bilar utan nån människa','4 hundar','fyra människor med en hund'],[]);
});

test('all-library filters retain negations and OR applies shared exclusions to each subject',()=>{
  assert.deepEqual(libraryQuery('sök i hela biblioteket utan hund'),{all:true,text:'utan hund'});
  assert.deepEqual(libraryQuery('alla mina foton utan människor'),{all:true,text:'utan människor'});
  assert.deepEqual(libraryQuery('"alla bilder utan hund"'),{all:false,text:'"alla bilder utan hund"'});
  const withCat=item('cat4',[{name:'katt',count:1},{name:'person',count:4}]);
  const album=[...set,withCat];
  const preview=new PreviewIndex();
  for(const a of album)preview.put(a);
  const cases:[string,string[]][]=[
    ['4 personer utan hund eller katt',['four']],
    ['hund eller katt men inga personer',['dog','cat']],
    ['hund eller katt utan personer',['dog','cat']],
    ['hund utan katt eller katt utan hund',['dog','cat','pair','cat4']],
    ['hund\nkatt utan personer',['dog','cat','pair']],
    ['fyra eller fem personer',['four','cat4','five']],
    ['"hund eller katt"',[]],
  ];
  for(const [query,ids] of cases){
    check([query],ids,album);
    assert.deepEqual(preview.search(query),computeLexicalScores(query,album),query);
  }
});

test('a group with nobody cropped differs from a group where not everyone is fully visible',()=>{
  const album=[...set,crowd('whole',4,0)];
  check(['gruppbild där ingen syns delvis','gruppbild där alla är helt synliga',
    'gruppbild där inga personer är avklippta'],['five','whole'],album);
  check(['4 personer varav ingen är avklippt','fyra personer där alla syns helt'],['whole'],album);
  check(['fyra personer där inte alla syns helt','fyra personer varav två bara syns delvis'],['four'],album);
  assert.equal(consistentMatch('gruppbild där ingen syns delvis',rink('x')),false);
  assert.equal(consistentMatch('gruppbild där ingen syns delvis',rink('y',{
    people_appearance_and_actions:'4 personer totalt, varav 0 delvis synliga.'})),true);
});

test('notes retain the quoted wording but do not assert excluded objects',()=>{
  const album=[{...item('pet'),searchNotes:'Hund utan personer'},{...item('empty'),searchNotes:'Ingen hund eller katt'}];
  check(['hund','hund utan människor','"Hund utan personer"'],['pet'],album);
  check(['katt','personer','hund med en person'],[],album);
  check(['"Ingen hund eller katt"'],['empty'],album);
});

test('precise owner totals and partial counts work across lines without borrowing from other subjects',()=>{
  const noted=(id:string,searchNotes:string)=>({...item(id),searchNotes});
  const album=[noted('one','Fyra personer, varav två syns bara delvis'),noted('rows','4 personer\n2 syns bara delvis'),
    noted('pets','4 hundar\n2 syns delvis'),noted('range','minst fyra personer'),
    noted('contradiction','4 personer\n3 personer\n2 syns delvis'),
    noted('unknown','4 personer\n2 syns delvis\n3 syns delvis'),noted('too-many','4 personer\n5 syns delvis'),
    {...crowd('clear',4,2),searchNotes:'4 personer varav ingen syns delvis'}];
  check(['fyra personer varav två bara syns delvis','två delvis synliga personer'],['one','rows'],album);
  check(['4 personer där ingen syns delvis'],['clear'],album);
  check(['4 personer'],['one','rows','unknown','too-many','clear'],album);
  check(['5 delvis synliga personer','3 delvis synliga personer'],[],album);
  const uncertain=[noted('lower','4 personer varav minst två syns delvis'),noted('approx','4 personer\nungefär två syns delvis')];
  check(['4 personer'],['lower','approx'],uncertain);
  check(['4 personer där ingen syns delvis','2 delvis synliga personer'],[],uncertain);
  check(['2 delvis synliga personer'],[],[noted('mixed','Fyra personer och tre hundar varav två syns delvis')]);
});

test('an owner correction remains visible when other labels precede the head count',()=>{
  const corrected={...crowd('corrected',2,0),searchNotes:'På hemlig utflykt\n4 personer'};
  for(const q of ['buss med fyra personer','fyra personer med buss','januari buss fyra personer']){
    const label=localExplanations(q,[corrected]).get('corrected')??'';
    assert.match(label,/Din beskrivning/u,q);
    assert.doesNotMatch(label,/2 personer|hemlig/u,q);
  }
});
