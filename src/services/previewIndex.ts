import {alternatives,computeLexicalScores,expandSwedishQueryToken,extractWords,lexicalClues,
  matchQueryFormsAgainstWords, type IndexedAsset,previewVocabulary} from './picfinderEngine';

// A lossless pre-filter for the free, offline preview. It only eliminates
// photos that cannot match a mandatory word. The regular scorer still checks
// relationships, counts, dates, quotes, exclusions and ranking.
type Posting=Set<IndexedAsset>;
const keys=(term:string)=>term.length<3?[]:[term.slice(0,3),'$'+term.slice(-3)];
const phrase=(text:string)=>extractWords(text).join(' ');
function add<K,V>(map:Map<K,Set<V>>,key:K,value:V){
  let group=map.get(key);
  if(!group)map.set(key,group=new Set());
  group.add(value);
}
function remove<K,V>(map:Map<K,Set<V>>,key:K,value:V){
  const group=map.get(key);
  if(!group)return;
  group.delete(value);
  if(!group.size)map.delete(key);
}

export class PreviewIndex {
  private photos=new Map<string,IndexedAsset>();
  private words=new Map<string,Posting>();
  private edges=new Map<string,Set<string>>();
  private everyday=new Map<string,Posting>();
  get size(){return this.photos.size}
  put(photo:IndexedAsset){
    const id=photo.localIdentifier;
    if(this.photos.get(id)===photo)return;
    this.remove(id);
    this.photos.set(id,photo);
    for(const word of previewVocabulary(photo)){
      if(!this.words.has(word))for(const key of keys(word))add(this.edges,key,word);
      add(this.words,word,photo);
    }
    for(const text of photo.everydayPhrases??[])add(this.everyday,phrase(text),photo);
  }
  remove(id:string){
    const photo=this.photos.get(id);
    if(!photo)return;
    this.photos.delete(id);
    for(const word of previewVocabulary(photo)){
      remove(this.words,word,photo);
      if(!this.words.has(word))for(const key of keys(word))remove(this.edges,key,word);
    }
    for(const text of photo.everydayPhrases??[])remove(this.everyday,phrase(text),photo);
  }
  private matches(term:string){
    // Prefix/suffix expansion follows the same word boundaries as the
    // scorer. Small words are exact unless inflected by the same routine.
    const options=new Set<string>();
    for(const form of expandSwedishQueryToken(term)){
      options.add(form);
      if(term==='person'||term==='cykel')continue;
      for(const key of keys(form))for(const word of this.edges.get(key)??[])options.add(word);
    }
    const group:Posting=new Set();
    for(const word of options)if(matchQueryFormsAgainstWords(term,[word])>0){
      for(const asset of this.words.get(word)??[])group.add(asset);
    }
    return group;
  }
  search(query:string){
    const candidates:Posting=new Set();
    for(const choice of alternatives(query)){
      const {primary,parsed}=lexicalClues(choice);
      let narrow:Posting|undefined;
      for(const term of primary){
        if(/^(?:\d+|noll|ett|två|tre|fyra|fem|sex|sju|åtta|nio|tio|elva|tolv)$/u.test(term))continue;
        const hits=this.matches(term);
        if(!narrow)narrow=hits;
        else for(const photo of narrow)if(!hits.has(photo))narrow.delete(photo);
        if(!narrow.size)break;
      }
      if(!narrow)return computeLexicalScores(query,[...this.photos.values()]);
      for(const photo of narrow)candidates.add(photo);
      for(const photo of this.everyday.get(parsed.positiveQuery)??[])candidates.add(photo);
    }
    return computeLexicalScores(query,[...candidates]);
  }
}
