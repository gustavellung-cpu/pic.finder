// Called after literal phrases and negations have been separated. Translate
// words about a group into ordinary count constraints, never a generic OR.
const plurals = '(?:personer(?:na)?|pers|människor(?:na)?|folk|people|persons)';
const amount = '(?:[1-9]\\d?|en|ett|två|tre|fyra|fem|sex|sju|åtta|nio|tio|elva|tolv|one|two|three|four|five|six|seven|eight|nine|ten)';
const howMany = '(?:(?:minst|högst|exakt|bara|precis|ungefär|at least|at most|exactly) )?' + amount;
const picture = '(?:grupp ?(?:bild(?:en|er|erna)?|foto(?:t|n|na)?|kort(?:et|en)?|porträtt(?:et|en)?)|group (?:photos?|pictures?|shots?))';
const crowd = '(?:(?:ett |hela |vårt |ett helt )?(?:gäng(?:et)?|sällskap(?:et)?)|(?:en |hela )?gruppen|(?:a )?group of)';
const people = new RegExp('^'+plurals+'$','u');
const phrase = (s:string) => new RegExp(' '+s+'(?= )','gu');
const range = phrase('(?:mellan|between) ('+amount+') (?:och|and) ('+amount+') '+plurals);
const groupPhoto = phrase('(?:en |ett |the |a )?'+picture+'(?: (?:av|på|med|of|with|där|where))?');
const groupName = phrase(crowd);
const numbered = phrase('(?:en grupp|grupp|'+crowd+') (?:på |av |med |om )?('+howMany+')(?: (?:st|stycken))?(?: '+plurals+')?');
const counted = new RegExp('^('+howMany+')(?: (?:st|stycken))?(?: '+plurals+')?(?= |$)','u');
const several = phrase('(?:en grupp (?:av |med )?|grupp (?:av |med )?|flera (?:stycken )?|ett antal |några |multiple |several |a few )'+plurals);
const groupPeople = phrase(crowd+' (?:av |med )?'+plurals);
const otherSubjects='(?:katter|hundar|djur|hästar|fåglar|cyklar|bilar|hundvalpar|kattungar|dogs|cats|animals|cars|bikes)';
// An omitted noun after "vi är fyra" is a person count. Preserve explicit
// nouns such as "fyra hundar", and never read a year as a head count.
const countTogether = phrase('(?:när |där )?(?:vi|oss|de) (?:är |va |var |blev )?('+howMany+')(?: (?:stycken|st))? (?:tillsammans|ihop|i en grupp|i samma grupp)');
const countVisible = phrase('('+howMany+') (?:st|stycken) (?:som )?(?:är med|syns|finns med)(?= i | på )');
const visibleGroup = phrase('(?:man ser |ser |syns |är med )?alla ('+amount+')(?= (?:på |i |$))');
const partsVisible = phrase('(?:bara |endast )?(?:halva kroppen|delar av kroppen|en del|delar|en del av kroppen) (?:på |av )?('+amount+') av (?:personerna|människorna|dem|oss)');
const halfPeople = phrase('('+amount+') (?:halva|delvis synliga|halvt synliga) (?:personer|människor)');
const weCount = phrase('(?:när |där |bara |alla )?(?:vi|oss|de) (?:är |va |var |blev )?('+howMany+')(?: (?:stycken|st))?(?= (?:på |i |vid |med |som |utan |varav |och |där |$))');
const countInPicture = phrase('(?:bara |alla |precis |exakt )?('+howMany+')(?: (?:stycken|st))? (?:på|i) (?:en |ett |samma )?(?:bild|bilden|foto|fotot|kort|kortet)');
const totalBeforePart=phrase('('+howMany+')(?: (?:stycken|st))?(?= (?:varav |därav |av vilka ))');
// Only an explicit total and an explicit, exact visible subset permit this
// subtraction. "Minst" and "ungefär" must not create invented exact counts.
const exactSplit=phrase('(?:vi (?:var|är) |alla )?('+amount+')(?: '+plurals+'| stycken)? (?:men |varav |där )(?:bara |endast )('+amount+')(?: av (?:oss|dem))? (?:syns helt|är helt synliga|är med helt)');
const amountValue=(word:string)=>/^\d+$/.test(word)?Number(word):
  Math.max('noll en två tre fyra fem sex sju åtta nio tio elva tolv'.split(' ').indexOf(word),
    'zero one two three four five six seven eight nine ten'.split(' ').indexOf(word),word==='ett'?1:-1);
const allPresent=phrase('(?:alla|vi|oss) ('+amount+') (?:är|var|kom) med');
const countFriends = phrase('('+howMany+') (?:vänner|kompisar|polare)');
const numberedObjects=phrase('(?:en grupp|grupp|'+crowd+') (?:på |av |med |om )?('+amount+') ('+otherSubjects+')');
const groupObjects=phrase('(?:en grupp|grupp|'+crowd+') (?:av |med )?('+otherSubjects+')');
const half = '(?:delvis|till hälften|till viss del|inte helt|bara lite|halvvägs)';
const cut = '(?:avklippt(?:a)?|avskur(?:en|na)|beskur(?:en|na)|halvt? (?:utanför|med)|skymd(?:a)?|dold(?:a)?|skymtar|avkapad(?:e)?|partially visible|partly visible)';
const edge = '(?:vid (?:bildens )?(?:bildkanten|kanten|kant)|i (?:bildkanten|kanten)|utanför (?:bilden|bild)|i utkanten(?: av bilden)?)';
const partial = phrase('(?:bara |endast |enbart )?(?:'+half+' (?:'+cut+'|synlig(?:a)?)|'+half+'|'+cut+')');
const edgePhrase = phrase('(?:delvis |halvvägs )?'+edge);
const subset = phrase('(?:varav |därav |av vilka |där |och |med |including |of whom )?'+
  '((?:minst |högst |exakt )?(?:'+amount+'|någon|några|någon av dem|someone)) '+
  '(?:(?:av (?:dem|dessa|personerna|människorna|oss|gänget)|personer|person|people|människa|människor) )?'+
  '(?:(?:som|bara|endast|enbart|syns|är|synlig|synliga|ses|visas|finns|är med|kan ses|is|are|only) )*'+
  '(delvis|bildkant)(?: (?:syns|är synlig|är synliga|visible))?');
const single = (s:string) => /^(?:one|en|ett)$/u.test(s) ? '1' : s;
function asGroup(rest:string) {
  if(/^(?:som |där )?(?:bara |endast )?(?:är |syns )?(?:bara |endast )?(?:delvis|till hälften|avklippta|beskurna|skymda|vid bildkanten)(?: |$)/u.test(rest))
    return ' minst 3 personer varav minst 1 '+rest+' ';
  const match=rest.match(counted);
  return match && (match[0]!==match[1] || !rest.slice(match[0].length).trim() ||
    /^(?:varav|där|tillsammans|med|av oss)(?: |$)/u.test(rest.slice(match[0].length).trim()))
    ? ' '+match[1]+' personer '+rest.slice(match[0].length).trim()+' '
    : ' minst 3 personer '+rest+' ';
}

// Group photos and "ett gäng" mean three or more unless the user specifies
// a number. "Flera" or "en grupp personer" keeps its existing lower bound of two.
export function peoplePhrases(input:string) {
  let text=(' '+input.trim()+' ')
    .replace(/ (?:vi|de) va (?=\d|två |tre |fyra |fem |sex |sju |åtta |nio |tio )/gu,' vi var ')
    .replace(/ (?:nån|någon) (?:som )?(?:bara )?sticker in i (?:bild|bilden|fotot)(?= )/gu,' någon delvis')
    .replace(/ (?:person(?:erna|er|en)?|människa|människor|någon) (?:som )?(?:bara |endast )?(?:är |var |kom )?(?:bara |endast )?med (?:lite|till hälften|delvis)(?= )/gu,
      m=>' '+m.trim().split(' ')[0]+' delvis')
    .replace(/ (?:syns|syntes) (?:bara |endast )?lite (?=i kanten |i bildkanten |vid kanten |vid bildkanten )/gu,' ')
    .replace(/ (?:(?:syns|syntes) (?:bara|endast)|(?:bara|endast) (?:syns|syntes)) lite(?= )/gu,' delvis')
    .replace(/ (?:hamnar|hamnat|hamnade|kom|är|var|nästan|bara|till hälften) (?=delvis utanför |utanför (?:bilden|bild) |i bildkanten |halvvägs ute ur )/gu,' ')
    .replace(/ (?:halvvägs|delvis|till hälften) ute ur (?:bilden|bild|fotot)(?= )/gu,' delvis')
    .replace(/ (?:klippt|kapad) (?=i kanten |i bildkanten |vid kanten |vid bildkanten )/gu,' ')
    .replace(/ i (?:ena|den ena) (?=kanten |bildkanten )/gu,' i ')
    .replace(/ (?:någon|nån) (?:halv|delvis synlig) (?:person|människa)(?= )/gu,' någon delvis')
    .replace(/ (?:man ser |jag ser )?(?:bara |endast )?(?:del|delar|en bit|en del|hälften) av (?:någon|nån|personen|människan|en person)(?= )/gu,' någon delvis')
    .replace(/ halva (?:någon|personen) syns(?= )/gu,' någon delvis')
    .replace(partsVisible,' $1 delvis personer')
    .replace(halfPeople,' $1 delvis personer')
    .replace(countTogether,' $1 personer')
    .replace(countVisible,' $1 personer')
    .replace(visibleGroup,' $1 personer')
    .replace(/ (\d+)(?:st(?:ycken)?)?(?=pers(?:oner)? | )/gu,' $1')
    .replace(/ (\d+)(?=pers(?:oner)? )/gu,' $1 ')
    .replace(/ (?:vi|oss|de) (?:alla |allihop |allihopa )?(?:var |är )?(?:samlade|samlats|allihop|allihopa)(?= )/gu,' minst 3 personer')
    .replace(/ (?:när |där )?(?:vi|de) som (?:står|sitter|är) (?=vid |på |i |med )/gu,' minst 2 personer ')
    .replace(/ (?:allihop|allihopa)(?= )/gu,' minst 3 personer')
    .replace(/^(?: grupper| (?:bilder|foton) på grupper) $/u,' minst 3 personer ')
    .replace(/ (?:lite |till en del )(?=avklippt|skymd|beskuren|beskurna|utanför )/gu,' ')
    .replace(/ (?:bara |endast )?syns (?:bara |lite )?(?=i bildkanten |vid bildkanten )/gu,' syns ')
    .replace(/ (?:där |som )?man (?:bara )?ser (?:bara )?(?:en del|delar) av (?=\d+ |två |tre |fyra )/gu,' delvis ')
    .replace(exactSplit,(raw:string,total:string,whole:string,offset:number,full:string)=>{
      if(/(?:minst|högst|ungefär|omkring|cirka|least|most)$/.test(full.slice(0,offset)))return raw;
      const n=amountValue(total),remaining=n-amountValue(whole);
      return remaining>0&&remaining<n?' '+n+' personer varav '+remaining+' delvis personer':raw;
    })
    .replace(allPresent,' $1 personer')
    .replace(totalBeforePart,' $1 personer')
    .replace(weCount,' $1 personer')
    .replace(countInPicture,' $1 personer')
    .replace(countFriends,' $1 personer')
    .replace(/ (?:flera|ett par eller flera) (?:st|stycken) (?=på (?:samma |en )?(?:bild|kort|foto) )/gu,' minst 2 personer ')
    .replace(/ (?:mer|fler) än (?:en|ett|1) (?:person|människa)(?= )/gu,' minst 2 personer')
    .replace(/ (?:gruppen|gänget|sällskapet) (?:med|på|om) (?=\d|två |tre |fyra |fem |sex |sju |åtta |nio |tio )/gu,' en grupp på ')
    .replace(/ (?:halvt|halvvägs|delvis) utanför (?:bild|bilden|fotot|ramen)(?= )/gu,' delvis')
    .replace(/ (?:bara |enbart )?(?:delar av kroppen|halva kroppen|en halv person)(?= )/gu,' delvis person')
    .replace(range,(_,lo:string,hi:string)=>' minst '+single(lo)+' personer högst '+single(hi)+' personer')
    .replace(/ (?:vi|oss|alla vi|alla oss) (två|tre|fyra|fem|sex|sju|åtta|nio|tio|[2-9])(?= )/gu,' $1 personer')
    .replace(/ (?:en |ett )?(trio|kvartett)(?: (?:av |med )?(?:personer|människor))?(?= )/gu,
      (_,n:string)=>n==='trio'?' 3 personer':' 4 personer')
    .replace(/ (?:en |ett )?(?:folkmassa|folksamling|stor grupp (?:av |med )?(?:personer|människor)|stort gäng(?: (?:personer|människor))?)(?= )/gu,' minst 6 personer')
    .replace(numberedObjects,' $1 $2')
    .replace(groupObjects,' minst 3 $1')
    .replace(numbered,' $1 personer')
    .replace(groupPeople,' minst 3 personer')
    .replace(several,' minst 2 personer')
    .replace(groupName,' minst 3 personer')
    .replace(/ (?:vi |de )?(?:står|sitter|är|syns) (?:ihop|tillsammans|bredvid varandra)(?= )/gu,' tillsammans')
    .replace(/ (?:tillsammans |ihop )?på (?:en och )?samma (?:bild|foto)(?= )/gu,' ')
    .replace(/ (?:sammanlagt|totalt|inalles|in total)(?= )/gu,' ');
  // Preserve other subjects. A group photo of a dog must include people too,
  // while a group of dogs is not evidence that any people are present.
  if(groupPhoto.test(text)){
    text=text.replace(groupPhoto,' ').replace(/ +/g,' ');
    const words=text.trim().split(' ');
    const hasCount=words.some((w,i)=>people.test(w)&&counted.test(words.slice(Math.max(0,i-1),i).join(' ')));
    if(!hasCount){
      const rest=text.trim().replace(/^(?:ett |en |the )?(?:grupp |gäng )?(?:personer|människor|folk|people)(?: |$)/u,'');
      text=asGroup(rest);
    }
  }
  text=text.replace(/ +/g,' ')
    .replace(/ (?:en del|delar|hälften) av (två|tre|fyra|[1-9]\d?) (?=personer |människor )/gu,' $1 delvis ')
    .replace(/ (?:kan |går att )?(?:bara |endast )?(?:se|ser) (?:en del|delar|hälften) av (?=(?:\d+|två|tre|fyra) )/gu,' delvis ')
    .replace(/ (?:bara |endast )?(?:en del|delar|hälften) av (?:en |några )?(personer|person|människor|människa)(?= )/gu,' delvis $1')
    .replace(/ (?:vid |i )?(?:den )?(vänstra|högra) (?:kanten|bildkanten)(?= )/gu,
      (_,side:string)=>' bildkant '+(side==='vänstra'?'vänster':'höger'))
    .replace(edgePhrase,' bildkant')
    .replace(partial,' delvis')
    .replace(/ (?:syns |är )?(?:bara |endast )?med (?:till hälften|delvis)(?= )/gu,' delvis')
    .replace(/ (?:delvis|bildkant) (två|tre|fyra|[1-9]\d?) (?=personer |människor )/gu,' $1 delvis ')
    .replace(/ (?:varav|där|med|och) (?:en |någon )?(?:av dem )?(?:bara )?skymtar(?= )/gu,' minst 1 delvis personer')
    .replace(subset,(_,raw:string,attr:string)=>{
      const count=raw.replace(/(?:någon(?: av dem)?|someone)$/u,'minst 1').replace(/några$/u,'minst 2')
        .replace(/(?:^| )(?:en|ett|one)$/u,m=>m.startsWith(' ')?' 1':'1');
      return ' '+count+' '+attr+' personer';
    })
    .replace(/ (delvis|bildkant) personer (?:personer|person|människor|människa)(?= )/gu,' $1 personer')
    .replace(/ (?:minst )?1 personer (?:av dem |av dessa )?(delvis|bildkant)(?= )/gu,' 1 $1 personer')
    .replace(/ (?:bilder|foton) (?:där |med )?(?:man kan se |man ser )?(?:ett |en )?(?=minst )/gu,' ')
    .replace(/ (?:som |där )?(?:folk|personer|människor) (?:är|står|sitter|syns) (?:samlade|tillsammans|ihop)(?= )/gu,' personer')
    .replace(/ (?:när |där )?(?:vi|de) (?:är|var) (?=minst |[1-9]|två |tre |fyra )/gu,' ')
    .replace(/ +/g,' ');
  return text.trim();
}
