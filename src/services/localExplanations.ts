import {alternatives,computeLexicalDetails,lexicalClues,type IndexedAsset} from './picfinderEngine';
import {categories,subjectTerms} from './photoVocabulary';

const known=new Set(Object.values(categories));
const colors=new Set('röd blå grön gul svart vit lila rosa grå brun orange'.split(' '));
const date=new Intl.DateTimeFormat('sv-SE',{day:'numeric',month:'short',year:'numeric'});
const start=(s:string)=>s[0].toLocaleUpperCase('sv-SE')+s.slice(1);

// Describe only evidence for a visible hit. Do not copy raw text, names,
// file paths, personal notes or OCR from the index onto the gallery.
export function localExplanations(query:string, visible:IndexedAsset[]){
  const result=new Map<string,string>();
  if(!query||!visible.length)return result;
  const choices=alternatives(query);
  const rows=choices.map(part=>({
    words:new Set(lexicalClues(part).primary),
    details:computeLexicalDetails(part,visible)
  }));
  for(const photo of visible){
    const id=photo.localIdentifier;
    const hit=rows.find(row=>row.details[id]?.score>0);
    if(!hit)continue;
    const {words,details}=hit;
    const signals=details[id].reasons;
    const pieces:string[]=[];
    const objects=photo.analysis?.objects??[];
    const notes=signals.includes('Egen beskrivning');
    const people=objects.filter(o=>o.name==='person');
    if(notes)pieces.push('Din beskrivning');
    if(signals.includes('Exakt fras'))pieces.push('Exakt fras');
    else if(signals.includes('OCR-text'))pieces.push('Text i bilden');
    if(words.has('person')&&!notes){
      const total=photo.describedPeople?.total??people.reduce((n,o)=>n+(o.count??1),0);
      const clipped=photo.describedPeople?.partial??people.reduce((n,o)=>n+(o.attributes?.includes('delvis')?o.count??1:0),0);
      const unsure=!photo.describedPeople&&photo.analysis?.uncertainPeople;
      if(total>0){
        const label=(unsure?'Minst ':'')+total+(total===1?' person':' personer');
        pieces.push(label+(clipped>0&&clipped<=total?(total===1?' syns delvis':', '+clipped+' syns delvis'):''));
      }
    }
    for(const obj of objects){
      if(!known.has(obj.name)||obj.name==='person'||!subjectTerms(obj.name).some(t=>words.has(t)))continue;
      const color=obj.attributes?.find(c=>colors.has(c)&&words.has(c));
      if(!color&&objects.some(o=>o.name===obj.name&&o.attributes?.some(c=>colors.has(c)&&words.has(c))))continue;
      const title=start((color?color+' ':'')+obj.name);
      if(!pieces.includes(title))pieces.push(title);
      if(pieces.length>=3)break;
    }
    if(signals.includes('Datum')){
      const taken=new Date(photo.creationDate);
      if(Number.isFinite(taken.getTime()))pieces.push(date.format(taken));
    }
    if(!pieces.length){
      if(signals.includes('Sökfras i bildanalysen'))pieces.push('Likadan sökfras i analysen');
      else if(signals.includes('Huvudmotiv'))pieces.push('Träff i motiv eller titel');
      else if(signals.includes('Uteslutning'))pieces.push('Undantaget saknas i analysen');
      else if(signals.includes('Tagg'))pieces.push('Träff i bildens sökord');
      else pieces.push('Träff i bildbeskrivningen');
    }
    result.set(id,pieces.slice(0,3).join(' · '));
  }
  return result;
}
