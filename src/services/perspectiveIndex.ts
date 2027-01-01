import {concepts} from './photoCandidates';
import {describedPeople,descriptionVersion,summary,SHORTLIST_SIZE,RANK_BYTES,
  type PhotoDescription,type SearchIntent} from './photoDescriptions';
import {alternatives,extractWords,parseSearchQuery} from './picfinderEngine';
import {memoryLanguage} from './memoryLanguage';
import {peoplePhrases} from './peopleQuery';
import {equivalents} from './photoVocabulary';

// One term may occur in multiple fields. The bit mask caps the contribution
// of repetitive text and keeps speculative associations out of hard filters.
const SV=1,EN=2,PHRASING=4,STORY=8,MOOD=16,PEOPLE=32,DETAIL=64,OCR=128,RELATED=256;
const VISIBLE=SV|EN|STORY|MOOD|PEOPLE|DETAIL;
const weights=[16,16,12,17,15,19,18,4,6];
const normal=new Uint8Array(512),printed=new Uint8Array(512);
for(let mask=1;mask<512;mask++){
  for(let i=0;i<9;i++)if(mask&(1<<i))normal[mask]=Math.max(normal[mask],weights[i]);
  if((mask&VISIBLE)&&(mask&PHRASING))normal[mask]+=3;
  printed[mask]=(mask&OCR)?30:normal[mask];
}
const stop=new Set(('hitta visa visas alla min mitt mina bild bilden bilder bilderna foto fotot foton där vi jag det är var vid med på från och om som en ett i till den av eller '+
  'syns synlig synliga bara det där när våra vår oss mig vem något nåt den där ja väl lite gärna man kan finns som gjorde '+
  'find show the a an picture photo where of at on by in and or with visible only my our me when we was is this').split(' '));
const tokens=(text:string)=>extractWords(text).filter(w=>!stop.has(w)&&w.length<=96);
const wordCache=new Map<string,string[]>();
function variants(word:string){
  const found=wordCache.get(word);
  if(found)return found;
  const list=concepts(word).filter(w=>w&&!stop.has(w));
  if(wordCache.size<16000)wordCache.set(word,list);
  return list;
}
const numberWords: Record<string,number>={en:1,ett:1,one:1,två:2,two:2,tre:3,three:3,fyra:4,four:4,
  fem:5,five:5,sex:6,six:6,sju:7,seven:7,åtta:8,eight:8,nio:9,nine:9,tio:10,ten:10};
function constraints(input:string){
  const text=peoplePhrases(memoryLanguage(input));
  const counts:{number:number;op:string;partial:boolean}[]=[];
  for(const [,op,value,subset] of text.matchAll(/(?:^| )(?:(minst|högst|exakt|at least|at most) )?(\d+|[a-zåäö]+) (?:(delvis|bildkant) )?(?:personer|person|people|pers|människor|människa|folk)(?= |$)/gu)){
    if(!Object.hasOwn(numberWords,value)&&!/^\d+$/.test(value))continue;
    counts.push({op,number:Number(value)||numberWords[value]||0,partial:!!subset});
  }
  if(!counts.some(c=>c.partial)&&/(?:^| )(?:delvis|bildkant) (?:personer|person|people|pers|människor|människa|folk)(?: |$)/u.test(text))
    counts.push({op:'minst',number:1,partial:true});
  return counts;
}
function countFits(q:ReturnType<typeof constraints>,count:ReturnType<typeof describedPeople>){
  if(!count)return true;
  return q.every(({op,number,partial})=>{
    const n=partial?count.partial:count.total;
    return op==='minst'||op==='at least'?n>=number:op==='högst'||op==='at most'?n<=number:n===number;
  });
}

export type PhotoFeatures={
  image_id:string; version:number; terms:string[]; masks:Uint16Array;
  ocr?:string;
  count?:{total:number;partial:number};
};
export function photoFeatures(doc:PhotoDescription):PhotoFeatures{
  const d=summary(doc);
  const terms=new Map<string,number>();
  function add(text:string,mask:number){
    for(const word of tokens(text)){
      // Short exact OCR tokens such as model and receipt numbers are useful.
      for(const token of variants(word))terms.set(token,(terms.get(token)??0)|mask);
    }
  }
  add(d.full_description_sv,SV);add(d.full_description_en,EN);
  if('everyday_user_phrasings_sv' in doc)for(const text of doc.everyday_user_phrasings_sv)add(text,PHRASING);
  add(d.setting_and_time,STORY);add(d.category_and_mood,MOOD);
  add(d.people_and_subjects,PEOPLE);add(d.objects_and_details,DETAIL);
  add(d.visible_text_ocr,OCR);
  for(const word of d.search_keywords)add(word,RELATED);
  return {image_id:d.image_id,version:descriptionVersion(doc),terms:[...terms.keys()],
    masks:Uint16Array.from(terms.values()),count:describedPeople(doc),
    ocr:d.visible_text_ocr?' '+extractWords(d.visible_text_ocr).join(' ')+' ':undefined};
}

// One insertion, deletion, substitution or adjacent transposition. Never
// fuzz quoted text, people's counts or short strings such as "is" and "bil".
function near(a:string,b:string){
  if(Math.abs(a.length-b.length)>1)return false;
  if(a.length>b.length)return near(b,a);
  let i=0;
  while(i<a.length&&a[i]===b[i])i++;
  if(i===a.length)return true;
  if(a.length<b.length)return a.slice(i)===b.slice(i+1);
  return a.slice(i+1)===b.slice(i+1)||
    (a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2));
}
function buckets(word:string){
  const mid=Math.floor(word.length/2);
  return [word.slice(0,2),'$'+word.slice(-2),'~'+word.slice(mid-1,mid+1)];
}
function queryHints(positive:string){
  const hints:string[][]=[];
  if(/(?:något|nåt) gott|vi åt|käkade|middagen|hungrig|\bmat\b/u.test(positive))
    hints.push(['måltid','mat','middag','lunch','fika','dessert','pizza','food','meal','tårta']);
  if(/på isen|isyta|skridsko|hocke|isrink/u.test(positive))
    hints.push(['ishockey','isrink','skridskor','skridskoåkning','puck','frusen','ice']);
  if(/vatten|vattnet|vid sjön|waterfront/u.test(positive))hints.push(['vatten','sjö','hav','strand','brygga']);
  if(/mys|hängde|polare|kompis/u.test(positive))hints.push(['vänner','kompisar','sällskap','social','mysigt']);
  return hints;
}

export class PerspectiveIndex {
  private entries=new Map<string,number>();
  private rows:(PhotoFeatures|undefined)[]=[];
  private inverted=new Map<string,Map<number,number>>();
  private spelling=new Map<string,Set<string>>();
  private free:number[]=[];
  get size(){return this.entries.size}
  put(row:PhotoFeatures){
    this.remove(row.image_id);
    const slot=this.free.pop()??this.rows.length;
    this.entries.set(row.image_id,slot);this.rows[slot]=row;
    for(let i=0;i<row.terms.length;i++){
      const term=row.terms[i];
      let list=this.inverted.get(term);
      if(!list){
        this.inverted.set(term,list=new Map());
        if(term.length>=5&&/^\p{L}+$/u.test(term)){
          for(const prefix of buckets(term)){
            let words=this.spelling.get(prefix);
            if(!words)this.spelling.set(prefix,words=new Set());
            words.add(term);
          }
        }
      }
      list.set(slot,row.masks[i]);
    }
  }
  remove(id:string){
    const slot=this.entries.get(id);
    if(slot===undefined)return;
    for(const term of this.rows[slot]!.terms){
      const list=this.inverted.get(term)!;
      list.delete(slot);
      if(!list.size){
        this.inverted.delete(term);
        for(const prefix of buckets(term)){
          const words=this.spelling.get(prefix);
          words?.delete(term);
          if(!words?.size)this.spelling.delete(prefix);
        }
      }
    }
    this.entries.delete(id);this.rows[slot]=undefined;this.free.push(slot);
  }
  private correct(term:string){
    if(term.length<5||term.length>28||!(/^\p{L}+$/u.test(term))||this.inverted.has(term))return [];
    const matches=new Set<string>();
    for(const key of buckets(term))for(const word of this.spelling.get(key)??[]){
      if(near(term,word))matches.add(word);
      if(matches.size>=5)return [...matches];
    }
    return [...matches];
  }
  candidates(query:string,scope:readonly string[],intent?:SearchIntent){
    const choices=alternatives(query);
    const parsed=parseSearchQuery(choices.length===1?choices[0]:query);
    const positive=peoplePhrases(memoryLanguage(parsed.positiveQuery));
    const n=this.rows.length;
    const scores=new Int32Array(n),best=new Uint8Array(n),masks=new Uint16Array(n);
    const touched=new Int32Array(n);
    const previous=new Uint16Array(n);
    const multi=choices.length>1;
    const counts=multi?[]:constraints(parsed.positiveQuery);
    if(!multi&&parsed.excludePartialPeople)counts.push({number:0,op:'exakt',partial:true});
    const quoted=parsed.exactPhrases.map(t=>' '+extractWords(t).join(' ')+' ');
    const bonus=parsed.ocrFocused||intent?.text_search||/\b(kvitto|receipt|text|skylt)\b/u.test(positive);
    function apply(list:Map<number,number>|undefined,scale:number,negative:boolean,table:Uint8Array){
      if(!list)return;
      for(const [slot,mask] of list){
        if(negative&&!(mask&VISIBLE))continue;
        if(!masks[slot])touched[used++]=slot;
        masks[slot]|=mask;
        best[slot]=Math.max(best[slot],Math.round(scale*table[mask]));
      }
    }
    let used=0;
    const group=(terms:string[],amount:number,negative=false,literal=false)=>{
      const table=literal||bonus?printed:normal;
      const seen=new Set<string>();
      for(const word of terms){
        const list=literal?[word]:variants(word);
        for(const t of list){
          if(seen.has(t))continue;
          seen.add(t);apply(this.inverted.get(t),t===word?1:.86,negative,table);
        }
        if(!negative&&!literal&&amount>=1)for(const t of this.correct(word))apply(this.inverted.get(t),.73,false,table);
      }
      for(let j=0;j<used;j++){
        const slot=touched[j];
        const together=!!(previous[slot]&masks[slot]&VISIBLE);
        scores[slot]+=Math.round(amount*(best[slot]+(!negative&&together?4:0)));
        previous[slot]=masks[slot];masks[slot]=0;best[slot]=0;
      }
      used=0;
    };
    for(const phrase of parsed.exactPhrases)for(const word of extractWords(phrase))group([word],2,false,true);
    for(const word of new Set(tokens(positive)))group([word],1);
    for(const hint of queryHints(positive))group(hint,.9);
    for(const idea of intent?.concepts??[])group([idea.clue,...idea.alternatives].flatMap(tokens),.8);
    for(const word of new Set([...parsed.excludedTerms,...(intent?.excluded_terms??[]).flatMap(tokens)]))group([word],-3,true);

    const list:{id:string;score:number}[]=[];
    for(const id of scope){
      const slot=this.entries.get(id);
      if(slot===undefined)continue;
      const row=this.rows[slot]!;
      const count=row.count;
      if(row.ocr&&quoted.length)for(const phrase of quoted)if(row.ocr.includes(phrase))scores[slot]+=72;
      const countScore=counts.length&&count?(countFits(counts,count)?42:-90):0;
      list.push({id,score:scores[slot]+countScore});
    }
    list.sort((a,b)=>b.score-a.score);
    // Spread tied scores across the timeline. Cap the transfer to the UI
    // while leaving space for long OCR records that exceed the byte budget.
    const ids:string[]=[];
    const reserve:string[]=[];
    for(let i=0;i<list.length&&reserve.length<SHORTLIST_SIZE;){
      let end=i+1;
      while(end<list.length&&list[i].score===list[end].score)end++;
      const take=Math.min(end-i,SHORTLIST_SIZE-ids.length);
      const positions=new Set<number>();
      const add=(dest:string[],amount:number)=>{
        for(let j=0;j<amount;j++){
          let at=i+(amount===1?0:Math.round(j*(end-i-1)/(amount-1)));
          while(positions.has(at))at=at+1===end?i:at+1;
          dest.push(list[at].id);
          positions.add(at);
        }
      };
      add(ids,take);
      add(reserve,Math.min(end-i-take,SHORTLIST_SIZE-reserve.length));
      i=end;
    }
    return {ids:ids.concat(reserve),indexed:list.length};
  }
}
export function fitRankRequest(ids:string[],docs:Map<string,PhotoDescription>){
  const encoder=new TextEncoder();
  const result:PhotoDescription[]=[];
  let bytes=2;
  for(const id of ids){
    const doc=docs.get(id);
    if(!doc)continue;
    const n=encoder.encode(JSON.stringify(doc)).length+1;
    if(bytes+n>RANK_BYTES)continue;
    result.push(doc);bytes+=n;
    if(result.length>=SHORTLIST_SIZE)break;
  }
  return result;
}

// A semantic score can never override an explicitly catalogued count or an
// exact quotation. Associations and hypothetical phrases cannot veto a hit.
export function consistentMatch(query:string,doc:PhotoDescription):boolean{
  const choices=alternatives(query);
  if(choices.length>1)return choices.some(choice=>consistentMatch(choice,doc));
  const parsed=parseSearchQuery(choices[0]??query);
  const count=describedPeople(doc);
  if(parsed.excludePartialPeople&&count?.partial)return false;
  if(!countFits(constraints(parsed.positiveQuery),count))return false;
  if(count?.total && parsed.excludedTerms.some(t=>(equivalents.get(t)??t)==='person'))return false;
  const d=summary(doc);
  const evidence=[d.full_description_sv,d.full_description_en,d.people_and_subjects,d.objects_and_details,d.setting_and_time,d.category_and_mood];
  const fields=evidence.map(t=>' '+extractWords(t).join(' ')+' ');
  const ocr=' '+extractWords(d.visible_text_ocr).join(' ')+' ';
  if(parsed.exactPhrases.some(p=>![...fields,ocr].some(t=>t.includes(' '+extractWords(p).join(' ')+' '))))return false;
  if(parsed.excludedTerms.some(t=>/^(?:selfies?|spegelselfie|självporträtt)$/u.test(t))&&
     fields.some(t=>/ (?:spegelselfie|selfies?|selfien|selfiefoto|självporträtt|self portrait) /u.test(t.replace(/ (?:ingen|inte en|no|not a) (?:spegel)?selfie /gu,' '))))return false;
  return true;
}
