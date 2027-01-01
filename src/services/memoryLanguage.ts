// Spoken shorthand is normalized only after separating quotes and exclusions.
// Keep names, object attributes and numbers in the remaining query.
export function memoryLanguage(text: string) {
  return (' ' + text + ' ')
    .replace(/^ (?:var (?:är|finns)|vart är) (?=(?:det |den |de |alla |mina |bild|kort|foto))/u,' ')
    .replace(/ (?:en |ett )?(?:sån|sånt|sådan|sådant) där (?=(?:bild|foto|kort|\p{L}+bild))/gu,' ')
    .replace(/ (?:nåt|något|någon|nån) (?=kort |foto |bild )/gu,' ')
    .replace(/ (?:bilder|foton|kort)(?: som)? (?:jag|vi) har (?=på |av |med )/gu,' ')
    .replace(/ (?:samtliga|alla mina|alla) (?=(?:bilder|foton|kort) )/gu,' ')
    .replace(/^ (?:allt|dom) med (?=\S)/u,' ')
    .replace(/ (?:i|ur|från) (?:min kamerarulle|mitt galleri)(?= )/gu,'')
    .replace(/ (?:in|on) the same (?:photo|picture|pic|shot|frame)(?= )/gu,'')
    .replace(/ pics? (?=of |with |where )/gu,' photos ')
    .replace(/ (?:nån|någon) (?=som |är |var |kom |syns |skymtar |med |vid |i |delvis |bara |sticker )/gu,' någon ')
    .replace(/ (?:vårat |vårt |ett )?(?:kompisgäng(?:et)?|vängäng(?:et)?|polargäng(?:et)?)(?= )/gu,' ett gäng')
    .replace(/ (?:vårat|vårt) gäng(?= )/gu,' ett gäng')
    .replace(/ (?:i|på) (?:en |ett |samma )?(?:kortet|kort|fotot)(?= $)/gu,' på bilden')
    .replace(/ (?:var|är) med(?= $)/gu,'')
    .replace(/ ihop(?= $)/gu,'')
    .replace(/ (?:i|ur|från|igenom) (?:hela (?:mitt )?(?:biblioteket|bildbiblioteket|bibliotek|bildbibliotek|kamerarullen|galleriet)|mitt (?:bild)?bibliotek|kamerarullen)(?: efter)?(?= )/gu,'')
    .replace(/ (?:hela (?:mitt )?(?:biblioteket|bildbiblioteket|bibliotek|bildbibliotek|galleriet|kamerarullen)|mitt (?:bild)?bibliotek)(?= )/gu,'')
    .replace(/^(?: (?:kan|skulle) du)? (?:sök|söka|leta|kolla)(?: efter)?(?= )/u,'')
    .replace(/ (?:antingen|gärna|typ)(?= )/gu,'')
    .replace(/ (?:när |där )?(?:jag|vi) (?:fotade|knäppte|tog kort på|tog en bild på|tog ett foto på)(?= )/gu,'')
    .replace(/ (?:åt mig|för mig)(?= $)/gu,'')
    .replace(/ (?:som |där )?det är (?=\d|två |tre |fyra |fem |en |ett )/gu,' ')
    .replace(/ finns det (?:någon|nån|något|nåt|några) (?=bilder |bild |foton |foto |kort )/gu,' ')
    .replace(/ (?:the |that )?one (?:where |with )(?=.)/gu,' ')
    .replace(/ (?:the )?group (?:pic|pics|snap)(?= )/gu,' group photo')
    .replace(/ (?:by|next to) (?:a |an |the )?(?=bus |car |lake |sea |beach |water )/gu,' ')
    .replace(/ (?:uppe |högt uppe )?(?:i |på )?(?:ett |ett högt )?(?:fjället|fjällen|bergen|bergstoppen|bergstoppar|bergslandskap|bergslandskapet|berg)(?= )/gu,' berg')
    .replace(/ (?:landskap med|utsikt över|landskapsbild med) (?=berg |hav |strand |skog |sjö )/gu,' ')
    .replace(/ (röd|blå|grön|gul|svart|vit|brun|lila|orange|grå|rosa)färga(?:d|t|de)(?= )/gu,' $1')
    .replace(/ (?:ihop|tillsammans) med(?= )/gu,' med')
    .replace(/ vår (?=(?:hund|katt|vovve|kisse|bil|cykel|båt|familj|dator|lägenhet|trädgård|grupp|stuga|resa)(?:en|et)? )/gu,' ')
    .replace(/ (?:foton|bilder|kort|bilden|fotot|kortet) (?:som |från )?(?:där |när )?(?:det finns|det syns|man ser|jag tog|jag såg|vi såg)(?= )/gu,'')
    .replace(/ (?:en |ett )?(?:kortet|korten|kort) (?=på |där |med |av |från )/gu,' ')
    .replace(/ (?:som )?(?:jag|vi) (?:såg|hade|tog|fotade|knäppte|fångade)(?: då)?(?= $)/gu,'')
    .replace(/ (?:en |ett )?(?:grupbild|gruppbld|gruppbilden|gruppfotoo)(?= )/gu,' gruppbild')
    .replace(/ (?:perssoner|perosner|personner|pesoner|persnoer)(?= )/gu,' personer')
    .replace(/ (?:på |i )?(?:ett och samma|samma) (?:kort|fotografi|foto|bild)(?= )/gu,' på samma bild')
    .replace(/ (?:en |ett )?(?:hel |hela )?(?:gäng|grupp|sällskap)(?:et)? (?:med |av )?(?:kompisar|polare|vänner)(?= )/gu,' ett gäng')
    .replace(/ (?:sommartid|i somras|på sommaren)(?= )/gu,' sommar')
    .replace(/ (?:i vintras|på vintern)(?= )/gu,' vinter')
    .replace(/ (?:i höstas|på hösten)(?= )/gu,' höst')
    .replace(/ (?:i våras|på våren)(?= )/gu,' vår')
    .replace(/ (?:bild|foto|kort) (?:från |av )?(?:då |när )?(?:jag|vi) (?:var|hade|såg) (?=en |ett |min |datorn |bilder |många |flera )/gu,' ')
    .replace(/ (?:kommer du ihåg|jag minns|minns du|det var|jag tror det var|det där fotot från|den där gången|den där|det där|då vi|då jag) /gu,' ')
    .replace(/ (?:när |where |when )?(?:vi|jag|man|we|i) (?:var|va|är|hängde|satt|stod|såg|hade|were|was) (?=vid |i |på |med |ute |utomhus |inne |inomhus |on |by |at |in |berg )/gu,' ')
    .replace(/ (?:när )?(?:(?:något|nåt|någonting|det|den) (?:riktigt |så |super)?(?:gott|goda)(?: som)? )?(?:vi|jag) (?:åt|käkade)(?= |$)/gu,' mat')
    .replace(/ (?:något|nåt|någonting) gott(?: att (?:äta|käka))?(?= )/gu,' mat')
    .replace(/ (?:something (?:tasty|good|delicious)|food) (?:that )?(?:we|i) ate(?= )/gu,' mat')
    .replace(/ (?:på |under )?(?:kvällen|kvällstid)(?= )/gu,' kväll')
    .replace(/ (?:vid |nära |intill )?(?:vattnet|vattenbrynet)(?= )/gu,' vatten')
    .replace(/ (?:på |ute på )?isen(?= )/gu,' isyta')
    .replace(/ (?:i |ute i )?(?:solen|solskenet)(?= )/gu,' solljus')
    .replace(/ (?:kompisgänget|vängänget|hela gänget)(?= )/gu,' ett gäng')
    .replace(/ (?:närbild(?:en)?|close up) (?:på |av |of )?(?:små )?detaljer(?= )/gu,' närbild')
    .replace(/ (?:viktig|tryckt|läsbar) text(?= )/gu,' text')
    .replace(/ (?:på |från )?(?:våran|vårt|våra|min|mitt|mina) (?=\S)/gu,' ')
    .replace(/ (pizza|pizzan|tårtan|tårta|macka|mackan|hamburgare|hamburgaren|mat|maten) (?:som )?(?:vi|jag) (?:åt|käkade)(?= )/gu,' $1')
    .replace(/ (?:någon|nån)(?= (?:med (?:en |ett |sin |min )?|vid (?!bildkanten|kanten)|bakom |framför ))/gu,' person')
    .replace(/ (?:en |ett )?(hund|katt|mat|buss|bil|cykel|natur)(?:bild(?:en|er|erna)?|foto(?:t|n|na)?)(?= )/gu,' $1')
    .replace(/ +/g,' ').trim();
}

// Expressions like "ute vid vattnet" require a scene, not just a blue
// object. Never infer an event (match, holiday) or relationship from props.
export function sceneEvidence(scene: string[], subjects: string[], ocr: string) {
  const hints: string[] = [];
  if (scene.some(w => /^(strand|hav|sjö|brygga|kaj|kust|sjöstrand|flod|vattenfall)$/u.test(w))) hints.push('vatten');
  if (scene.some(w => /^(strand|hav|berg|fjäll|kust|sjö|brygga|skog|park|himmel|utomhus|gata|sandstrand|hamn|vulkan|klippa|strandkant|väg)$/u.test(w))) hints.push('utomhus');
  if (subjects.includes('skridskor') || scene.some(w => /^(isrink|skridskobana|skridskoåkning|ishockey)$/u.test(w))) hints.push('isyta');
  if (ocr.replace(/[^\p{L}\d]/gu,'').length >= 5) hints.push('text');
  return hints;
}

// A building called "biblioteket" or an OCR quote is not a scope request.
const scope='(?:hela (?:mitt )?(?:(?:bild)?bibliotek(?:et)?|bildgalleriet|kamerarullen|galleriet)|mitt (?:bild)?bibliotek|min kamerarulle|mitt galleri|(?:alla|samtliga) (?:mina )?(?:bilder|foton|kort)(?: på (?:mobilen|telefonen|min iphone)| i (?:hela )?(?:mitt (?:bild)?bibliotek|(?:bild)?biblioteket|kamerarullen|galleriet))?|all (?:my )?photos|(?:my |the )?entire library)';
const action='(?:(?:kan du |vill du )?(?:sök(?:a)?|leta|kolla|titta|gå|hitta|öppna|visa(?: mig)?|ta fram|leta fram|search|show) (?:igenom |bland |i |in )?)?';

const scopeOnly=new RegExp('^'+action+scope+'[.!?]*$','iu');
const scopeFirst=new RegExp('^'+action+scope+'\\s*(?::|(?:efter|med|på|av|där|som|for|with)(?=\\s|$))\\s*','iu');
// A negative condition belongs to the search, even if it is the first
// word after the scope. Only strip the command itself.
const negativeScope=new RegExp('^'+action+scope+'\\s+(?=(?:utan|inte|ej|ingen|inga|inget|without|not|no)\\s+|-\\p{L})','iu');
const scopeLast=new RegExp('\\s+(?:i|ur|från|in) '+scope+'[.!?]*$','iu');

// Keep scope commands out of OCR and out of paid calls. Quotes, exclusions
// and ordinary words inside a description always remain part of the query.
export function libraryQuery(raw: string) {
  const value = raw.trim();
  if(scopeOnly.test(value))return {all:true,text:''};
  const prefix=scopeFirst.exec(value)??negativeScope.exec(value);
  if(prefix)return {all:true,text:value.slice(prefix[0].length).trim()};
  const tail=scopeLast.exec(value);
  if(tail && (value.match(/["“”„]/gu)?.length??0)%2===0)return {all:true,text:value.slice(0,tail.index).trim()};
  return {all:false,text:value};
}
