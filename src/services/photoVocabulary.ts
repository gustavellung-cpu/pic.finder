export const categories:Record<string,string> = {
  person:'person', bicycle:'cykel', car:'bil', motorcycle:'motorcykel', airplane:'flygplan',
  bus:'buss', train:'tåg', truck:'lastbil', boat:'båt', 'traffic light':'trafikljus',
  'fire hydrant':'brandpost', 'stop sign':'stoppskylt', 'parking meter':'parkeringsautomat',
  bench:'bänk', bird:'fågel', cat:'katt', dog:'hund', horse:'häst', sheep:'får', cow:'ko',
  elephant:'elefant', bear:'björn', zebra:'zebra', giraffe:'giraff', backpack:'ryggsäck',
  umbrella:'paraply', handbag:'handväska', tie:'slips', suitcase:'resväska', frisbee:'frisbee',
  skis:'skidor', snowboard:'snowboard', 'sports ball':'boll', kite:'drake', 'baseball bat':'basebollträ',
  'baseball glove':'basebollhandske', skateboard:'skateboard', surfboard:'surfbräda',
  'tennis racket':'tennisracket', bottle:'flaska', 'wine glass':'vinglas', cup:'kopp',
  fork:'gaffel', knife:'kniv', spoon:'sked', bowl:'skål', banana:'banan', apple:'äpple',
  sandwich:'smörgås', orange:'apelsin', broccoli:'broccoli', carrot:'morot', 'hot dog':'varmkorv',
  pizza:'pizza', donut:'munk', cake:'tårta', chair:'stol', couch:'soffa', 'potted plant':'krukväxt',
  bed:'säng', 'dining table':'bord', toilet:'toalett', tv:'tv', laptop:'dator', mouse:'datormus',
  remote:'fjärrkontroll', keyboard:'tangentbord', 'cell phone':'mobiltelefon', microwave:'mikrovågsugn',
  oven:'ugn', toaster:'brödrost', sink:'diskho', refrigerator:'kylskåp', book:'bok', clock:'klocka',
  vase:'vas', scissors:'sax', 'teddy bear':'nalle', 'hair drier':'hårtork', toothbrush:'tandborste'
};

// Synonyms are interchangeable. Broader categories only expand the photo index,
// so a query for a pet can match a cat, while a dog never matches an unknown pet.
const groups:Record<string,string>={
  person:'personen personer personerna människa människan människor människorna folk pers people persons human humans',
  apelsin:'apelsiner apelsinen apelsinerna oranges', berg:'berget bergen fjällen fjäll mountain mountains',
  dalgång:'dalgången dalgångar valley', porträtt:'porträttet portrait',
  hund:'hundar hunden hundarna vovve vovven vovvar vovvarna jycke jycken jyckar jyckarna hundis dog dogs',
  katt:'katten katter katterna kisse kissen kissar kissarna kattis missekatten cat cats',
  bil:'bilen bilar bilarna personbil personbilen personbilar personbilarna cars',
  buss:'bussen bussar bussarna buses', cykel:'cykeln cyklar cyklarna bicycles bike bikes elcykel elcyklar elcykeln trampcykel trampcyklar',
  motorcykel:'motorcykeln motorcyklar motorcyklarna mc motorbike',
  flygplan:'flygplanet flygplanen flygmaskin plane planes',
  tåg:'tåget tågen trains', båt:'båten båtar båtarna boats',
  husdjur:'husdjuret husdjuren sällskapsdjur sällskapsdjuret sällskapsdjuren pet pets',
  djur:'djuret djuren animal animals', fordon:'fordonet fordonen vehicle vehicles',
  fågel:'fågeln fåglar fåglarna birds', häst:'hästen hästar hästarna horses',
  ko:'kon kor korna cows', bok:'boken böcker böckerna books',
  mobiltelefon:'mobil mobilen mobiler mobilerna telefon telefonen telefoner telefonerna mobiltelefonen mobiltelefoner mobiltelefonerna smartphone phone phones',
  lastbil:'lastbilen lastbilar lastbilarna trucks', trafikljus:'trafikljuset trafikljusen trafiksignal trafiksignaler',
  boll:'bollen bollar bollarna ball balls', tennisracket:'tennisracketen tennisracketar tennisracketarna tennisrack',
  skidor:'skidorna', slips:'slipsen slipsar slipsarna', ryggsäck:'ryggsäcken ryggsäckar ryggsäckarna backpacks',
  paraply:'paraplyet paraplyer paraplyerna umbrellas', stol:'stolen stolar stolarna chairs',
  bord:'bordet borden tables table', tv:'teven tvn teve television',
  flaska:'flaskan flaskor flaskorna bottles', tangentbord:'tangentbordet tangentborden keyboards',
  dator:'datorn datorer datorerna laptop laptops computer computers',
  kopp:'koppen koppar kopparna mugg muggen muggar cups', soffa:'soffan soffor sofforna',
  blomma:'blomman blommor blommorna flower flowers', tulpan:'tulpanen tulpaner tulpanerna tulip tulips',
  strand:'stranden stränder stränderna beach', hav:'havet sea', skog:'skogen skogar skogarna forest',
  bakgrund:'bakgrunden background', mitten:'centrum center centre middle',
  höger:'högersidan right', vänster:'vänstersidan left',
  delvis:'avklippt avklippta avskuret beskuren beskuret partly partially cropped',
  bildkant:'bildkanten kanterna bildkanterna edge edges',
  svartvit:'svartvita svartvitt', grå:'grey gray', brun:'brown', lila:'purple', rosa:'pink',
  favorit:'favoriter favoriterna favoritbilder favoritbild favorite favorites',
  liggande:'landskapsformat widescreen', stående:'porträttformat', kvadratisk:'kvadratiska kvadratiskt square',
  två:'two', tre:'three', fyra:'four', fem:'five', sex:'six', sju:'seven', åtta:'eight', nio:'nine', tio:'ten'
};
export const equivalents=new Map<string,string>();
for(const [en,sv] of Object.entries(categories)){
  // The detector's "orange" class is a fruit, but "orange" in our Swedish index is a colour.
  if(en!=='orange' && !en.includes(' '))equivalents.set(en,sv);
}
for(const [key,forms] of Object.entries(groups)){
  for(const form of forms.split(' '))equivalents.set(form,key);
}

const broader:Record<string,string[]>={
  hund:['djur','husdjur'], katt:['djur','husdjur'], hundvalp:['hund','djur','husdjur'],
  kattunge:['katt','djur','husdjur'], sportbil:['bil','fordon'], elbil:['bil','fordon'],
  tulpan:['blomma'], ros:['blomma'], solros:['blomma']
};
for(const name of 'häst ko får fågel björn elefant zebra giraff'.split(' '))broader[name]=['djur'];
for(const name of 'bil buss tåg cykel motorcykel lastbil'.split(' '))broader[name]=['fordon'];
export function subjectTerms(name:string):string[]{
  return Object.hasOwn(broader,name)?[name,...broader[name]]:[name];
}
