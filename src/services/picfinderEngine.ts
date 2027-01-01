import {equivalents,subjectTerms} from './photoVocabulary.ts';
import {memoryLanguage,sceneEvidence} from './memoryLanguage.ts';
import {peoplePhrases} from './peopleQuery.ts';
export interface DetectedObject {
  name: string;
  count?: number;
  attributes?: string[];
  locationInFrame?: string;
}

export interface AnalysisConfidence {
  overall: number;
  ocrLegible: boolean;
  uncertainDetails?: string[];
}

export interface ImageAesthetics {
  lighting: string;
  mood: string;
  dominantColors: string[];
  aestheticScore: number;
  suggestedAlbum: string;
}

export interface ImageAnalysis {
  uncertainPeople?: boolean;
  suggestedTitle?: string;
  primarySubject?: string;
  description: string;
  mediaType: string;
  objects: DetectedObject[];
  relations: string[];
  scene: string[];
  activities?: string[];
  dominantColors?: string[];
  backgroundColors?: string[];
  visibleText?: string | null;
  tags: string[];
  confidence?: AnalysisConfidence;
  aesthetics?: ImageAesthetics;
}

export interface IndexedAsset {
  localIdentifier: string;
  libraryId?: string;
  imageUrl: string;
  thumbnailUrl?: string;
  width?: number;
  height?: number;
  fileSizeBytes?: number;
  title: string;
  creationDate: string;
  modificationDate: string;
  status: 'pending' | 'indexed' | 'failed';
  isFavorite?: boolean;
  personOrPet?: string;
  duplicateGroup?: string;
  albumCategory?: string;
  isUserUpload?: boolean;
  mediaType?: string;
  descriptionText?: string;
  // A full remembered wording is a separate signal. Do not mix individual
  // speculative words into the detector's positive or negative evidence.
  everydayPhrases?: string[];
  describedPeople?: {total: number; partial: number};
  searchNotes?: string;
  analysis?: ImageAnalysis;
  documentProof?: string;
  ocrText?: string;
  searchDocument?: string;
  embedding?: number[];
  embeddingModel?: string;
  analysisModel?: string;
  lastError?: string;
  indexedAt?: string;
}

export interface PhotoLibrarySpace {
  id: string;
  name: string;
  description?: string;
  createdAt: string;
}

export const DEFAULT_PHOTO_LIBRARIES: PhotoLibrarySpace[] = [
  {
    id: 'default',
    name: 'Huvudbibliotek',
    description: 'Alla personliga foton, husdjur, porträtt och resor',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'work-docs',
    name: 'Kvitton & Dokument',
    description: 'Fakturor, kodskärmar, anteckningar och viktiga skärmdumpar',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

export function filterAssetsByLibrary(
  assets: IndexedAsset[],
  libraryId: string
): IndexedAsset[] {
  if (!libraryId || libraryId === 'all') return assets;
  return assets.filter((a) => (a.libraryId || 'default') === libraryId);
}

export type ConfidenceLabel = 'Exakt träff' | 'Hög relevans' | 'Semantisk träff';

export interface SearchResult {
  id: string;
  semantic: number;
  lexical: number;
  score: number;
  matchReasons?: string[];
  confidenceLabel?: ConfidenceLabel;
}

export interface SearchIntentHints {
  intent?: string;
  expandedTerms?: string[];
  requiredMediaTypes?: string[];
  requiredColors?: string[];
  excludedTerms?: string[];
  ocrFocused?: boolean;
}

export interface SearchOutcome {
  query?: string;
  results: SearchResult[];
  textOnly: boolean;
  fallbackReason?: string;
  intentMeta?: SearchIntentHints;
}

export interface ParsedSearchQuery {
  positiveQuery: string;
  excludePartialPeople?: boolean;
  exactPhrases: string[];
  excludedTerms: string[];
  requiredMediaTypes: string[];
  requiredColors: string[];
  ocrFocused: boolean;
}

export interface RankingOptions {
  semanticWeight: number;
  minSemantic: number;
  maxGapFromTop: number;
  limit: number;
}

export const DEFAULT_RANKING_OPTIONS: RankingOptions = {
  semanticWeight: 0.66,
  minSemantic: 0.42,
  maxGapFromTop: 0.19,
  limit: 1000,
};

const KNOWN_COLOR_TOKENS = new Set([
  'röd', 'röda', 'rött',
  'blå', 'blåa', 'blått',
  'gul', 'gula', 'gult',
  'grön', 'gröna', 'grönt',
  'svart', 'svarta',
  'vit', 'vita', 'vitt',
  'grå', 'gråa', 'grått',
  'brun', 'bruna', 'brunt', 'gyllenbrun',
  'orange', 'rosa', 'lila', 'beige', 'turkos', 'silver', 'guld',
]);

const COLOR_CANONICAL: Record<string, string> = {
  röda: 'röd',
  rött: 'röd',
  blåa: 'blå',
  blått: 'blå',
  gula: 'gul',
  gult: 'gul',
  gröna: 'grön',
  grönt: 'grön',
  svarta: 'svart',
  vita: 'vit',
  vitt: 'vit',
  gråa: 'grå',
  grått: 'grå',
  bruna: 'brun',
  brunt: 'brun',
};

const MEDIA_TYPE_HINTS: Array<{ pattern: RegExp; mediaType: string }> = [
  { pattern: /\b(kvitto|kvitton|kassakvitto|fakturor|faktura)\b/i, mediaType: 'kvitto' },
  { pattern: /\b(skärmdump|skärmdumpar|screenshot|screenshots|skärmavbild)\b/i, mediaType: 'skärmdump' },
  { pattern: /\b(dokument|dokumenten|pdf|intyg|avtal|kontrakt|papper)\b/i, mediaType: 'dokument' },
  { pattern: /\b(teckning|teckningar|illustration|skiss)\b/i, mediaType: 'teckning' },
];

const OCR_FOCUS_PATTERN =
  /\b(text|ocr|skylt|registreringsskylt|regnummer|nummerplåt|kod|lösenord|kvitto|kvitton|belopp|summa|pris|kr|datum|adress|namn|titel|står det)\b/i;

// Season calculation as in SearchDocument.season(for: date)
export function getSeason(date: Date): string {
  const month = date.getMonth() + 1;
  if (month === 12 || month === 1 || month === 2) return 'vinter';
  if (month === 3 || month === 4 || month === 5) return 'vår';
  if (month === 6 || month === 7 || month === 8) return 'sommar';
  return 'höst';
}

export function extractWords(text: string): string[] {
  return (text || '')
    .normalize('NFC')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) || [];
}

/**
 * Conservatively derives base Swedish stems for inflected query words (e.g. "bilar" -> "bil",
 * "kvitton" -> "kvitto", "blommor" -> "blomma") without expanding short tokens aggressively.
 */
export function expandSwedishQueryToken(token: string): string[] {
  const t = (token || '').toLowerCase().trim();
  if (!t) return [];
  const forms = new Set<string>([t]);

  if (Object.hasOwn(COLOR_CANONICAL,t)) {
    forms.add(COLOR_CANONICAL[t]);
  }

  // Plural / definite Swedish noun stripping only on longer tokens
  if (t.length >= 6 && t.endsWith('erna')) forms.add(t.slice(0, -4));
  if (t.length >= 6 && t.endsWith('arna')) forms.add(t.slice(0, -4));
  if (t.length >= 6 && t.endsWith('orna')) {
    forms.add(t.slice(0, -4) + 'a');
    forms.add(t.slice(0, -4));
  }
  if (t.length >= 5 && t.endsWith('ar')) forms.add(t.slice(0, -2));
  if (t.length >= 5 && t.endsWith('er')) forms.add(t.slice(0, -2));
  if (t.length >= 5 && t.endsWith('or')) {
    forms.add(t.slice(0, -2) + 'a');
    forms.add(t.slice(0, -2));
  }
  if (t.length >= 5 && t.endsWith('en')) forms.add(t.slice(0, -2));
  if (t.length >= 5 && t.endsWith('et')) forms.add(t.slice(0, -2));
  if (t.length >= 6 && t.endsWith('on')) forms.add(t.slice(0, -1)); // kvitton -> kvitto

  return Array.from(forms);
}

/**
 * Parses natural-language Swedish/English photo search queries for quoted phrases,
 * negations ("utan snö", "inte röd"), media types, colors, and OCR focus.
 */
export function parseSearchQuery(rawQuery: string): ParsedSearchQuery {
  const query = (rawQuery || '').normalize('NFC').replace(/[“”„]/g, '"').trim();
  const exactPhrases: string[] = [];
  let working = query.replace(/"([^"]+)"/g, (_m, phrase) => {
    const clean = phrase.trim();
    if (clean) exactPhrases.push(clean.toLowerCase());
    return ' ';
  });

  const excludedTerms: string[] = [];
  // Negating visibility of a subset is different from excluding all people.
  // Quotes have already been separated, so signs and OCR stay literal.
  let excludePartialPeople=false;
  const allVisible=/^(?:alla syns helt|alla är helt synliga|alla kom med helt)[.!?]*$/iu.test(working.trim());
  working=working
    .replace(/(?:^|\s)inte alla (?:kom|är|var|syns|fick plats) (?:helt |med )?(?:med|helt)(?: synliga)?(?=\s|[,.!?]|$)/giu,' någon delvis')
    .replace(/(?:^|\s)(?:(?:där|varav|men|och|fast)\s+)?(?:ingen(?: (?:av (?:dem|oss|personerna)|person|människa))?(?: (?:syns|är|kom|var|syns bara|är bara))? (?:delvis(?: synlig)?|till hälften|skymtar|avklippt|avskuren|beskuren|skymd|i bildkanten|vid (?:bildkanten|kanten))|(?:utan|inga) (?:delvis synliga|avklippta|avskurna|beskurna|skymda) (?:personer|människor)|inga (?:personer|människor) (?:syns delvis|är (?:avklippta|avskurna|skymda|beskurna))|alla (?:syns helt|är helt synliga|kom med helt))(?=\s|[,.!?]|$)/giu,()=>{
    excludePartialPeople=true;
    return ' ';
  });
  if(excludePartialPeople&&allVisible)working='personer';
  // Match Swedish negation markers: "utan X", "inte X", "ej X", or "-word"
  working = working
    // Normalize incomplete framing before extracting exclusions. "Inte
    // helt med" is a positive clue, "inte en person" is an exclusion.
    .replace(/(?:^|\s)(?:där |man ser |där man ser )?inte (?:hela (?:personen|människan|kroppen)|en hel person)(?: syns| är med)?(?=\s|[,.!?]|$)/giu,' någon delvis')
    .replace(/(?:^|\s)(?:är|syns|syntes|kom|kommer) inte (?:helt med|med helt|helt(?: synlig(?:a)?)?)(?=\s|[,.!?]|$)/giu,' delvis')
    .replace(/(?:^|\s)(?:(?:där|och|men|fast) )?ingen (?:är|var|kom) med(?=\s|[,.!?]|$)/giu,' utan personer')
    .replace(/(?:^|\s)(?:(?:när|där) )?(?:det )?inte (?:är|var|finns|syns) (?:några|någon|nån) (personer|person|folk|människor|människa)(?: med)?(?=\s|[,.!?]|$)/giu,' utan $1')
    .replace(/(?:^|\s)utan att (?:(?:några|någon|nån) )?(personer|person|folk|människor|människa) (?:syns|är med|finns med)(?=\s|[,.!?]|$)/giu,' utan $1')
    .replace(/(?:^|\s)inte (?:kom|är|var|syntes|syns) (?:med helt|helt med|helt)(?=\s|[,.!?]|$)/giu,' delvis')
    .replace(/\b(?:(?:kom|kommer|fick plats|är|syns|är med)\s+)?inte (?:med helt|helt (?:synlig(?:a)?|med)|hela vägen med)(?=\s|$)/giu,'delvis')
    .replace(/(?:^|\s)(?:(?:där|och|men|fast)\s+)?(?:ingen|inga|inget|no)\s+([\p{L}]{2,})(?:\s+(?:är med|syns|finns med|alls))?(?=\s|[,.!?]|$)/giu,' utan $1')
    .replace(/(?:^|\s)(?:men|fast)\s+(?=(?:utan|inte|ej|not|without)\s)/giu,' ');
  working = working.replace(/\b(?:utan|inte|ej|without|not)\s+(?:(?:en|ett|någon|nån|något|nåt|några|a|an)\s+)?([\p{L}\p{N}]{2,})/giu, (_m, term) => {
    excludedTerms.push(term.toLowerCase());
    return ' ';
  });
  working = working.replace(/(?:^|\s)-([\p{L}\p{N}]{2,30})/gu, (_m, term) => {
    excludedTerms.push(term.toLowerCase());
    return ' ';
  });

  const words = extractWords(working);
  const requiredColors: string[] = [];
  for (const w of words) {
    if (KNOWN_COLOR_TOKENS.has(w)) {
      const canonical = COLOR_CANONICAL[w] || w;
      if (!requiredColors.includes(canonical)) {
        requiredColors.push(canonical);
      }
    }
  }

  const requiredMediaTypes: string[] = [];
  for (const hint of MEDIA_TYPE_HINTS) {
    if (hint.pattern.test(working) && !requiredMediaTypes.includes(hint.mediaType)) {
      requiredMediaTypes.push(hint.mediaType);
    }
  }

  const positiveQuery = words.join(' ');
  const ocrFocused = OCR_FOCUS_PATTERN.test(query) || exactPhrases.length > 0;

  return {
    positiveQuery,
    ...(excludePartialPeople?{excludePartialPeople}:{}),
    exactPhrases,
    excludedTerms: Array.from(new Set(excludedTerms)),
    requiredMediaTypes,
    requiredColors,
    ocrFocused,
  };
}

/**
 * Scores how accurately a single query token matches a list of words.
 * Prevents short-word false positives like "bil" matching "bild" or "mat" matching "format",
 * while still supporting Swedish compound nouns (e.g. "strand" in "sandstrand") when length >= 4.
 */
export function matchTokenAgainstWords(token: string, words: string[]): number {
  let best = 0;
  for (const w of words) {
    if (w === token) {
      return 1.0;
    }
    if (token.length >= 4 && w.startsWith(token)) {
      best = Math.max(best, 0.75);
    } else if (token.length >= 4 && w.includes(token)) {
      best = Math.max(best, 0.5);
    }
  }
  return best;
}

// Keep query scaffolding out of both the score and the required terms.
const filler = new Set((
  'hitta visa visas söker sök bilder bilderna bild bilden foton fotona fotografi fotografier foto fotot ' +
  'alla mina min mitt mig där finns det den de som med och av från på till är en ett i vid om när visar ' +
  'kan du jag vill se ni ser syns synlig synliga bara endast exakt precis ' +
  'föreställer innehåller tillsammans mot även både hittar varav här också att få fram samt ' +
  'the a an of photos with and show me pictures picture photo find in on at is are there where visible only exactly my'
).split(' '));
const months = 'januari februari mars april maj juni juli augusti september oktober november december'.split(' ');
const seasons = new Map([
  ['våren','vår'], ['sommaren','sommar'], ['hösten','höst'], ['vintern','vinter']
]);
const quantities = new Map(['noll','ett','två','tre','fyra','fem','sex','sju','åtta','nio','tio','elva','tolv'].map((word,i)=>[word,String(i)]));
const aliases = new Map([
  ['människor','person'], ['människa','person'], ['personer','person'], ['personerna','person'],
  ['people','person'], ['persons','person'],
  ['delvisa','delvis'],['avskuren','delvis'],['avskurna','delvis'],['beskurna','delvis'],
  ['bildkanten','bildkant'],['kanten','bildkant'],['kant','bildkant'],
  ['dog','hund'], ['dogs','hund'], ['cat','katt'], ['cats','katt'], ['car','bil'], ['cars','bil'],
  ['tulip','tulpan'], ['flower','blomma'], ['flowers','blomma'], ['receipt','kvitto'],
  ['screenshot','skärmdump'], ['screenshots','skärmdump'], ['skärmavbild','skärmdump'],
  ['red','röd'], ['blue','blå'], ['green','grön'], ['black','svart'], ['white','vit'], ['yellow','gul'],
  ['kvittot','kvitto'], ['hundvalpar','hundvalp'], ['blomman','blomma'], ['katten','katt'],
  ['ögon','öga'], ['ögonen','öga'], ['händer','hand'], ['händerna','hand'], ['män','man'], ['barnen','barn']
]);
function canonical(word:string) {
  return Object.hasOwn(COLOR_CANONICAL,word) ? COLOR_CANONICAL[word] : seasons.get(word) || equivalents.get(word) || aliases.get(word) || word;
}
function searchableWords(text:string): string[] {
  return extractWords(text).flatMap(word=>{
    const term=canonical(word);
    const color=term.replace(/^(ljus|mörk|blek|klar)/,'');
    if(color!==term && KNOWN_COLOR_TOKENS.has(color))return [term,canonical(color)];
    if(/^(sport|racing|person|brand|polis|el|hyr|leksaks)bil(en|ar|arna)?$/.test(term))return [term,'bil','fordon'];
    if(/^snö(fall|ig|täckt|klädd|boll|driva)/.test(term))return [term,'snö'];
    if(term==='svartvit'||term==='svartvitt')return [term,'svart','vit'];
    return subjectTerms(term);
  });
}
export function matchQueryFormsAgainstWords(token: string, words: string[]): number {
  if(!token)return 0;
  if(words.includes(token))return 1;
  if(/^\d+$/.test(token) || token==='person' || token==='cykel')return 0;
  let best=0;
  for(const form of expandSwedishQueryToken(token)){
    if(words.includes(form))return 0.94;
    if(form.length<3)continue;
    for(const word of words){
      // These compounds denote a different item, even if the spelling fits.
      if((form==='bord'&&word==='tangentbord')||
          (form==='dator'&&/^(datormus|datormöss|datorskärm|datorväska)$/u.test(word)))continue;
      if(word.startsWith(form)){
        const suffix=word.slice(form.length);
        if(/^(en|et|ar|er|or|arna|erna|orna|na|n|a|t|s)$/.test(suffix))return 0.94;
        if(form.length>=4 && suffix.length>=3 && !word.startsWith('hundra') && !KNOWN_COLOR_TOKENS.has(form))best=Math.max(best,0.78);
      }else if(form.length>=4 && word.endsWith(form) && word.length-form.length>=3)best=Math.max(best,0.7);
    }
  }
  return best;
}

// Bind modifiers to individual detections before counting. A blue and a red car
// cannot satisfy either "two red cars" or "one red and blue car".
const directional = new Set(['bakom','framför','ovanför','under','vänster','höger']);
const locations = new Set(['vänster','höger','mitten']);
const partialWord=(word:string)=>word==='delvis'||word==='bildkant';
const quantity=(word:string)=>quantities.get(word) || (/^[1-9]\d?$/.test(word)?word:undefined);
const isModifier=(word:string)=>KNOWN_COLOR_TOKENS.has(word)||partialWord(word)||!!quantity(word);
function subjectIndex(objects:DetectedObject[]){
  return objects.map(o=>{
    const names=searchableWords(o.name).flatMap(subjectTerms);
    const colors=(o.attributes||[]).flatMap(attr=>{
      const words=searchableWords(attr);
      return words.filter(w=>KNOWN_COLOR_TOKENS.has(w) &&
        (extractWords(attr).length===1 || names.some(n=>words.includes(n)) || words.includes('päls')));
    });
    const partial=(o.attributes||[]).some(a=>searchableWords(a).some(partialWord));
    return {names,colors,count:o.count,partial,places:searchableWords(o.locationInFrame||'')};
  });
}
function subjectPositions(tokens:string[]){
  return tokens.map((t,i)=>isModifier(t)||directional.has(t)||t==='mitten'||t==='minst'||t==='högst'?-1:i)
    .filter(i=>i>=0);
}

function countMatches(actual:number,op:string,n:string){
  return op==='minst'?actual>=Number(n):op==='högst'?actual<=Number(n):actual===Number(n);
}
function explicitCounts(lines:string[]){
  const counts=new Map<string,number>();
  const ambiguous=new Set<string>();
  for(const line of lines){
    const words=line.split(' ');
    for(let i=1;i<words.length;i++){
      const n=quantity(words[i-1]);
      if(!n || !/^(?:person|hund|katt|bil|cykel|buss|häst|fågel)$/.test(words[i]))continue;
      if(/^(?:minst|högst|max|cirka|ungefär|omkring|varav|eller|inte|utan|över|under|än)$/.test(words[i-2]))continue;
      if(words.slice(i+1,i+5).some(partialWord) && !words.includes('varav') &&
        !(quantity(words[i+1])&&partialWord(words[i+2]))&&
        !(quantity(words[i+2])&&partialWord(words[i+3])))continue;
      if(counts.has(words[i]) && counts.get(words[i])!==Number(n))ambiguous.add(words[i]);
      counts.set(words[i],Number(n));
    }
  }
  for(const subject of ambiguous)counts.delete(subject);
  return counts;
}

// Keep owner-provided corrections separate from detector output. A line
// such as "2 syns bara delvis" may refer back to a single explicit total.
// Neither a guess nor a second, conflicting number is an exact correction.
function noteEvidence(text:string){
  const lines:string[]=[],amounts:string[]=[];
  const explicit=new Set<number>(),implicit=new Set<number>();
  let uncertainPartial=false,uncertainImplicit=false;
  for(const raw of text.split('\n')){
    if(!raw.trim())continue;
    const choices=alternatives(raw);
    for(const choice of choices){
      const {parsed}=splitExclusions(choice);
      lines.push([parsed.positiveQuery,...parsed.exactPhrases].join(' '));
      if(choices.length!==1||/[?]|\d\s*[-–]\s*\d|(?:ingen|inga|inget) av /iu.test(raw))continue;
      const words=peoplePhrases(parsed.positiveQuery).split(' ').map(canonical);
      const literal=extractWords(parsed.positiveQuery).map(canonical);
      const ownSubject=literal.includes('person');
      if(parsed.excludePartialPeople&&ownSubject)explicit.add(0);
      amounts.push((ownSubject?words:literal).join(' '));
      // "Fyra personer och tre hundar, varav två skymtar" does not
      // identify two partially visible people.
      if(literal.some((word,i)=>quantity(literal[i-1])&&/^(?:hund|katt|bil|cykel|buss|häst|fågel)$/.test(word)))continue;
      for(let i=2;i<words.length;i++){
        if(words[i]!=='person'||!partialWord(words[i-1]))continue;
        const n=quantity(words[i-2]);
        if(!n)continue;
        if(/^(?:minst|högst|max|ungefär|cirka|omkring|över|under|än|mellan|eller|inte|utan)$/.test(words[i-3])){
          if(ownSubject)uncertainPartial=true;
          else uncertainImplicit=true;
          continue;
        }
        if(ownSubject)explicit.add(Number(n));
        else if(i===2||i===3&&words[0]==='varav')implicit.add(Number(n));
      }
    }
  }
  const counts=explicitCounts(amounts);
  if(counts.has('person')&&counts.size===1){
    for(const n of implicit)explicit.add(n);
    uncertainPartial||=uncertainImplicit;
  }
  const partial=explicit.size===1?[...explicit][0]:undefined;
  return {lines,counts,partial,mentionsPartial:explicit.size>0||uncertainPartial};
}
function objectEvidence(tokens:string[],nouns:number[],index:ReturnType<typeof indexPhoto>) {
  const {subjects,relations}=index;
  const bound=new Set<string>();
  let bonus=0;
  let corrected=false;
  // Only treat a direction between two nouns as a relation. A trailing
  // "till vänster" describes a position in the frame.
  for(const [k,i] of nouns.entries()){
    const subject=tokens[i], end=nouns[k+1]??tokens.length;
    const matches=subjects.filter(o=>matchQueryFormsAgainstWords(subject,o.names)>=0.9);
    const relation=tokens.slice(i+1,end).find(t=>directional.has(t));
    const other=tokens[end];
    if(relation && other && matches.length && subjects.some(o=>matchQueryFormsAgainstWords(other,o.names)>=0.9)){
      const forward=relations.some(words=>{
        const pivot=words.indexOf(relation);
        return pivot>0 && matchQueryFormsAgainstWords(subject,words.slice(0,pivot))>=0.9 &&
          matchQueryFormsAgainstWords(other,words.slice(pivot+1))>=0.9;
      });
      if(!forward)return null;
      bonus+=3;
    }
    const colors:string[]=[];
    let j=i-1, partial=false;
    while(j>=0 && (KNOWN_COLOR_TOKENS.has(tokens[j]) || partialWord(tokens[j]))){
      if(partialWord(tokens[j]))partial=true;
      else colors.push(tokens[j]);
      j--;
    }
    const n=quantity(tokens[j]);
    const op=tokens[j-1];
    const trailing=tokens.slice(i+1,end);
    if(subject==='person' && trailing.some(partialWord) && (end===tokens.length||!trailing.some(quantity)))partial=true;
    const place=locations.has(trailing[0]) && (!other || !directional.has(trailing[0]))?trailing[0]:undefined;
    const labelled=colors.length>0 && index.noteLines.some(line=>
      (' '+line+' ').includes(' '+[...colors].reverse().join(' ')+' '+subject+' '));
    if(subject==='bakgrund' && colors.length && index.backdrop){
      if(!colors.every(c=>index.backdrop!.includes(c)) && !labelled)return null;
      bonus+=3;
    }
    // A precise, unambiguous owner note can correct an undercount. Never
    // borrow a count from a different object, a range, or a partial subset.
    if(n && !partial && !place && !colors.length && index.noteCounts.has(subject)){
      const actual=index.noteCounts.get(subject)!;
      if(!countMatches(actual,op,n))return null;
      bound.add(tokens[j]);bonus+=4;corrected=true;
      continue;
    }
    if(subject==='person' && partial && !place && !colors.length && index.notePartial!==undefined){
      if(!index.notePartial||(n&&!countMatches(index.notePartial,op,n)))return null;
      if(n)bound.add(tokens[j]);
      bonus+=4;corrected=true;
      continue;
    }
    if(subject==='person' && index.describedPeople && !place && !colors.length){
      const actual=partial?index.describedPeople.partial:index.describedPeople.total;
      if(!actual || (n && !countMatches(actual,op,n)))return null;
      if(n){bound.add(tokens[j]);bonus+=3}
      if(partial)bonus+=2;
      continue;
    }
    if(!matches.length){
      if((partial || n) && subject==='person')return null;
      continue;
    }
    if(!partial && !colors.length && !place && !n)continue;
    if(subject==='person' && n && !partial && !place && !colors.length && index.uncertainPeople && op!=='minst')return null;
    const candidates=matches.filter(o=>(!partial || o.partial) && (!place || !o.places.length || o.places.includes(place))
      && (labelled && !n && !partial && !place || !o.colors.length || colors.every(c=>o.colors.includes(c))));
    if(!candidates.length)return null;
    if(n && subject==='person' && candidates.some(o=>o.count==null))return null;
    if(colors.length && candidates.some(o=>o.colors.length))bonus+=3;
    if(partial)bonus+=2;
    if(place && candidates.some(o=>o.places.includes(place)))bonus+=2;
    if(n && candidates.every(o=>o.count!=null)){
      const actual=candidates.reduce((sum,o)=>sum+o.count!,0);
      if(!countMatches(actual,op,n))return null;
      bound.add(tokens[j]);bonus+=3;
    }
  }
  return {bonus,bound,corrected};
}

// In "utan hund eller katt" the second noun continues an exclusion.
// A complete second clause ("... eller hund utan katt") stays independent.
const negativeTail=/(?:^|\s)(?:utan|inte|ej|ingen|inga|inget|without|no|not)\s+(?:(?:en|ett|någon|nån|några|a|an)\s+)?\p{L}+$/iu;
const singleNoun=/^(?:(?:en|ett|någon|nån|några|a|an)\s+)?\p{L}+[,.!?]?$/iu;
const sharedTail=/(?:\s+(?:men|fast|but)|,)\s+((?:utan|inte|ej|inga|ingen|inget|without|no|not)\s+[^"“”„]+)$/iu;
function joinChoices(group:string[]){
  if(group.length<2)return group;
  const end=group[group.length-1];
  const shared=sharedTail.exec(end)??(group.slice(0,-1).every(part=>singleNoun.test(part))
    ? /\s+((?:utan|without)\s+[^"“”„]+)$/iu.exec(end):null);
  if(shared)group[group.length-1]=end.slice(0,shared.index).trim();
  const clauses:string[]=[];
  for(const part of group){
    const previous=clauses.at(-1);
    if(previous&&negativeTail.test(previous)&&singleNoun.test(part)){
      clauses[clauses.length-1]+=' utan '+part;
    }else if(previous&&/^(?:\d{1,2}|två|tre|fyra|fem|sex|sju|åtta|nio|tio)$/iu.test(previous)&&
      /^(?:\d{1,2}|två|tre|fyra|fem|sex|sju|åtta|nio|tio) (?:personer|pers|människor)$/iu.test(part)){
      clauses[clauses.length-1]+=' personer';
      clauses.push(part);
    }else if(part)clauses.push(part);
  }
  return shared?clauses.map(part=>part+' '+shared[1]):clauses;
}

// Keep quoted text intact and never share conditions across separate lines.
export function alternatives(query:string){
  const parts:string[]=[];
  let group:string[]=[];
  let start=0, quoted=false;
  for(const m of query.matchAll(/["“”„]|[|;]|\r?\n|(?:^|\s)(?:eller|alternativt|elr|or|och\/eller|and\/or|\/)(?=\s|$)/giu)){
    if(/^["“”„]$/.test(m[0])){quoted=!quoted;continue}
    if(quoted)continue;
    const part=query.slice(start,m.index).trim();
    if(part)group.push(part);
    if(/[|;\n]/.test(m[0])){
      parts.push(...joinChoices(group));
      group=[];
    }
    start=m.index!+m[0].length;
  }
  const last=query.slice(start).trim();
  if(last)group.push(last);
  return parts.concat(joinChoices(group));
}
function descriptionTokens(text:string){
  // Remove conversational scaffolding only in its phrase context. Preserve
  // subjects, actions, quantities, explicit relations and exact quotations.
  const spoken=(' '+peoplePhrases(memoryLanguage(text))+' ')
    .replace(/^ (?:jag (?:skulle vilja|vill gärna) (?:se|hitta|ha)|(?:jag |vi )?letar efter|(?:kan du |skulle du kunna )?(?:plocka fram|ta fram|leta upp|leta fram|visa mig|hitta åt mig)) /u,' ')
    .replace(/ (?:på|i) (?:(?:en|ett) (?:och samma |enda )?|samma )?(?:bild|foto|fotografi)(?= )/gu,' ')
    .replace(/ (?:finns|syns|är) (?:med )?(?:ihop|tillsammans)(?= )/gu,' ')
    .replace(/ (?:bilder|foton|fotografier) (?:som |där man )?(?:har|innehåller|kan se) /gu,' ')
    .replace(/ (?:såväl|så väl) (.+?) som /gu,' $1 och ')
    .replace(/ några (?=personer |människor )/gu,' minst 2 ')
    .replace(/ någon (?=person |människa )/gu,' ')
    .replace(/ (?:till viss del|till en del|delvis avskurna|delvis avskuren)(?= )/gu,' delvis')
    .replace(/ (?:och )?(?:av vilka|av dessa|av dem) /gu,' varav ')
    .replace(/ (?:varav|därav) (en|ett|\d+|\p{L}+) (?:av dem |av dessa )?(?:bara |enbart |endast )?(?:syns|är synliga|är synlig) (?:bara |endast )?delvis(?= )/gu,' varav $1 delvis')
    .replace(/ (?:varav|därav) (?:en|ett) /gu,' varav 1 ')
    .replace(/ (?:endast |bara )?(?:en del av|delar av) (?:en |några )?(personer|person|människor|människa)(?= )/gu,' delvis $1')
    .replace(/ (?:längst |precis )?(?:ute )?(?:vid|i) (?:den |bildens )?(?:bildkanten|kanten|kant)(?= )/gu,' bildkant')
    .replace(/ (?:som )?(?:står|sitter|ligger) (?=till vänster |till höger |bredvid |framför |bakom |i mitten )/gu,' ')
    .replace(/ (?:en grupp (?:med )?|flera |flera stycken |multiple )(?=personer |människor |folk |people )/gu,' minst 2 ')
    .replace(/ (\d+)(?:st(?:ycken)?)?(?:\s+|(?=pers))/gu,' $1 ')
    .replace(/ (?:ett par|ett par stycken) (?=personer |människor |hundar |katter |bilar )/gu,' 2 ')
    .replace(/ (?:en|ett) (?:enda|ensam|ensamt) /gu,' 1 ')
    .replace(/ (\p{L}+|\d+) (?:stycken|st) /gu,' $1 ')
    .replace(/ (?:varav|därav) (\p{L}+|\d+) (?:som |av dem |bara |syns |är )*delvis(?: syns)?(?= |$)/gu,' $1 delvis personer')
    .replace(/ (?:där |som )?(?:man|jag|vi) (?:kan )?(?:ser|se|hittar) /gu,' ')
    .replace(/ (?:fler än|mer än) (\p{L}+|\d+) /gu,(phrase,t)=>quantity(t)?' minst '+(Number(quantity(t))+1)+' ':phrase)
    .replace(/ (?:at least|åtminstone) /gu,' minst ').replace(/ (?:at most|max|maximalt) /gu,' högst ')
    .replace(/ (minst|högst|exakt) (?:en|ett|one)(?= )/gu,' $1 1')
    .replace(/ (?:en|one) (?=(?:delvis |avskuren )?(?:person|människa) )/gu,' 1 ')
    .replace(/ (?:svart och vit|svart vit|black and white)(?:a|t)? /gu,' svartvit ')
    .replace(/ (?:till )?(vänster|höger) sida /gu,' $1 ')
    .replace(/ (\p{L}+) (?:som )?är (\p{L}+)(?= |$)/gu,(m,noun,w)=>KNOWN_COLOR_TOKENS.has(canonical(w))?' '+w+' '+noun:m)
    .replace(/ (?:varav|därav) (\p{L}+|\d+) (?:är |syns |bara |vid |i )*(delvis|avskurna|kanten|bildkanten|bildkant)(?= |$)/gu,' $1 $2 personer');
  const words=extractWords(spoken).filter(w=>!filler.has(w)).map(canonical)
    .flatMap(w=>w==='svartvit'?['svart','vit']:[w]);
  return words;
}

// Build search document matching PicFinder.kt SearchDocument builder
export function buildSearchDocument(
  analysis: ImageAnalysis,
  ocrText: string = '',
  creationDate?: Date
): string {
  const lines: string[] = [];

  if (analysis.suggestedTitle) {
    lines.push(`Titel: ${analysis.suggestedTitle}`);
  }
  if (analysis.primarySubject) {
    lines.push(`Huvudmotiv: ${analysis.primarySubject}`);
  }
  lines.push(`Beskrivning: ${analysis.description}`);
  lines.push(`Typ: ${analysis.mediaType}`);

  const objects = (analysis.objects || []).map((obj) => {
    const attrs = obj.attributes || [];
    const countPrefix = obj.count && obj.count > 1 ? `${obj.count}x ` : '';
    return `${countPrefix}${[...attrs, obj.name].join(' ')}`;
  });
  if (objects.length > 0) {
    lines.push(`Objekt: ${objects.join(', ')}`);
  }

  if (analysis.dominantColors && analysis.dominantColors.length > 0) {
    lines.push(`Färger: ${analysis.dominantColors.join(', ')}`);
  }

  if (analysis.relations && analysis.relations.length > 0) {
    lines.push(`Relationer: ${analysis.relations.join('; ')}`);
  }

  if (analysis.scene && analysis.scene.length > 0) {
    lines.push(`Miljö: ${analysis.scene.join(', ')}`);
  }

  if (analysis.activities && analysis.activities.length > 0) {
    lines.push(`Aktiviteter: ${analysis.activities.join(', ')}`);
  }

  if (analysis.tags && analysis.tags.length > 0) {
    lines.push(`Sökord: ${analysis.tags.join(', ')}`);
  }

  if (creationDate) {
    const monthFormatter = new Intl.DateTimeFormat('sv-SE', { month: 'long', year: 'numeric' });
    lines.push(`Tid: ${getSeason(creationDate)}, ${monthFormatter.format(creationDate)}`);
  }

  const text = [analysis.visibleText || '', ocrText]
    .map((s) => s.trim())
    .filter(Boolean)
    .join('\n');

  if (text.length > 0) {
    lines.push(`Text i bilden: ${text.slice(0, 1500)}`);
  }

  return lines.join('\n').slice(0, 7500);
}

// Vector math matching Accelerate vDSP
export function normalizeVector(v: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < v.length; i++) {
    sumSq += v[i] * v[i];
  }
  const norm = Math.sqrt(sumSq);
  if (norm <= 0) return v;
  return v.map((x) => x / norm);
}

export function blendVectors(primary: number[], secondary: number[], primaryWeight = 0.72): number[] {
  if (!secondary || secondary.length !== primary.length) {
    return normalizeVector(primary);
  }
  const a = normalizeVector(primary);
  const b = normalizeVector(secondary);
  const wA = Math.min(1, Math.max(0, primaryWeight));
  const wB = 1 - wA;
  const blended = a.map((val, i) => val * wA + b[i] * wB);
  return normalizeVector(blended);
}

export function dotProduct(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
  }
  return dot;
}

export interface LexicalScoreDetail {
  score: number;
  reasons: string[];
  excludedHit: boolean;
  semanticFloor?: number;
}

function indexPhoto(a:IndexedAsset) {
    const analysis=a.analysis;
    const title=searchableWords([a.title,a.personOrPet,analysis?.suggestedTitle,analysis?.primarySubject].join(' '));
    const ocr=searchableWords([a.ocrText,analysis?.visibleText].join(' '));
    const objects=analysis?.objects || [];
    const objectWords=searchableWords(objects.flatMap(o=>[o.name,...(o.attributes||[]),o.locationInFrame]).join(' '));
    const backdrop=analysis?.backgroundColors;
    const context=sceneEvidence(searchableWords((analysis?.scene||[]).join(' ')),objectWords,ocr.join(' '));
    const subjects=subjectIndex(objects);
    const note=a.searchNotes?noteEvidence(a.searchNotes):undefined;
    const noteCounts=note?.counts??new Map<string,number>();
    const people=subjects.filter(o=>o.names.includes('person'));
    const total=noteCounts.get('person')??a.describedPeople?.total??
      (people.length&&people.every(o=>o.count!==undefined)?people.reduce((sum,o)=>sum+o.count!,0):undefined);
    const notePartial=note?.partial!==undefined&&(total===undefined||note.partial<=total)?note.partial:undefined;
    const hasPartial=notePartial!==undefined?notePartial>0:
      note?.mentionsPartial||(a.describedPeople?a.describedPeople.partial>0:people.some(o=>o.partial));
    const relations=[...(analysis?.relations||[]),...(note?.lines??[])].map(searchableWords);
    const noteLines=(note?.lines??[]).map(l=>extractWords(l).map(canonical).join(' '));
    const notes=searchableWords(noteLines.join(' '));
    const format=a.width && a.height ? a.width===a.height?'kvadratisk':a.width>a.height?'liggande':'stående':'';
    const tags=searchableWords([a.isFavorite?'favorit':'',format,backdrop?.length?'bakgrund':'',...(backdrop||[]),...context,...(analysis?.tags||[]),...(analysis?.dominantColors||[]),
      analysis?.mediaType || a.mediaType,a.albumCategory].join(' '));
    const body=searchableWords([a.descriptionText,analysis?.description,analysis?.aesthetics?.lighting,analysis?.aesthetics?.mood,...(analysis?.scene||[]),
      ...(analysis?.relations||[]),...(analysis?.activities||[]),!analysis?a.searchDocument:''].join(' '));
    const date=new Date(a.creationDate);
    const dateWords=Number.isFinite(date.getTime())?[getSeason(date),months[date.getMonth()],String(date.getFullYear())]:[];
    const all=[...title,...tags,...objectWords,...ocr,...body,...notes,...dateWords];
    return {title,ocr,subjects,relations,notes,noteLines,noteCounts,notePartial,hasPartial,backdrop,objectWords,tags,body,dateWords,all,
      describedPeople:a.describedPeople,uncertainPeople:!!analysis?.uncertainPeople};
}

// The app replaces updated assets immutably. Weak keys free the index with the photo.
const photoIndexes=new WeakMap<IndexedAsset, ReturnType<typeof indexPhoto>>();
function getPhotoIndex(asset:IndexedAsset){
  let index=photoIndexes.get(asset);
  if(!index){
    index=indexPhoto(asset);
    photoIndexes.set(asset,index);
  }
  return index;
}

export function computeLexicalDetails(
  query: string,
  assets: IndexedAsset[],
  intentHints?: SearchIntentHints,
  mode: 'search' | 'context' = 'search'
): Record<string, LexicalScoreDetail> {
  const choices=alternatives(query);
  if(choices.length<2)return scoreDescription(choices[0]??'',assets,intentHints,mode);
  const overall:Record<string,LexicalScoreDetail>=Object.create(null);
  for(const choice of choices){
    // Global intent hints may contain exclusions from a different branch.
    const scores=scoreDescription(choice,assets,undefined,mode);
    for(const [id,d] of Object.entries(scores)){
      const prev=overall[id];
      if(!prev || (!d.excludedHit && (prev.excludedHit || d.score>prev.score)))overall[id]=d;
    }
  }
  return overall;
}

function splitExclusions(query:string) {
  // Negating "a red car" must still allow a blue car next to a red dog.
  const excludedPairs:{color:string,subject:string}[]=[];
  const cleaned=query.replace(/["“”„][^"“”„]*["“”„]|\b(?:utan|inte|ej|without|not)\s+(?:(?:en|ett|någon|nån|något|nåt|några|a|an)\s+)?(\p{L}+)\s+(\p{L}+)/giu,
    (match,modifier,noun)=>{
      if(!modifier || !KNOWN_COLOR_TOKENS.has(canonical(modifier.toLowerCase())) || filler.has(noun.toLowerCase()))return match;
      excludedPairs.push({color:canonical(modifier.toLowerCase()),subject:canonical(noun.toLowerCase())});
      return ' ';
    });
  return {excludedPairs,parsed:parseSearchQuery(cleaned)};
}

export function lexicalClues(query:string) {
  const {excludedPairs,parsed}=splitExclusions(query);
  const words=descriptionTokens(parsed.positiveQuery);
  const nouns=subjectPositions(words);
  const primary=[...new Set(words.filter(w=>w!=='minst' && w!=='högst' && !(words.includes('person')&&partialWord(w))))];
  return {excludedPairs,parsed,words,nouns,primary};
}

// Expose the exact same searchable vocabulary to the local preview worker.
// Count tokens may be satisfied by measured quantities absent from the text.
export function previewVocabulary(photo:IndexedAsset){
  return new Set(getPhotoIndex(photo).all);
}

function scoreDescription(query:string,assets:IndexedAsset[],intentHints:SearchIntentHints|undefined,mode:'search'|'context') {
  const {excludedPairs,parsed,words,nouns,primary}=lexicalClues(query);
  const expansions = [...new Set((intentHints?.expandedTerms || []).flatMap(extractWords)
    .filter(w=>!filler.has(w)).map(canonical).filter(w=>!primary.includes(w)))].slice(0,12);
  const hintedExclusions=(intentHints?.excludedTerms||[]).filter(t=>typeof t==='string')
    .map(t=>canonical(t.toLowerCase())).filter(t=>!primary.includes(t));
  const exclusions = [...parsed.excludedTerms.map(canonical),...hintedExclusions];
  const ocrFocused = parsed.ocrFocused || intentHints?.ocrFocused;
  const details:Record<string,LexicalScoreDetail> = Object.create(null);
  const phraseFields = (asset:IndexedAsset) => [asset.title,asset.personOrPet,asset.analysis?.suggestedTitle,
    asset.analysis?.primarySubject,asset.ocrText,asset.analysis?.visibleText,...(asset.searchNotes||'').split('\n')].filter(Boolean)
    .map(field=>' '+extractWords(field!).join(' ')+' ');
  const phrases=parsed.exactPhrases.map(p=>' '+extractWords(p).join(' ')+' ');
  if(!primary.length && !phrases.length && !exclusions.length && !excludedPairs.length && !parsed.excludePartialPeople)return details;
  let maxScore=0;
  for(const a of assets){
    const id=a.localIdentifier;
    const index=getPhotoIndex(a);
    const {title,ocr,notes,objectWords,tags,body,dateWords,all}=index;
    const evidence=objectEvidence(words,nouns,index);
    const fields=phrases.length?phraseFields(a):[];
    const excludedHit=(parsed.excludePartialPeople&&index.hasPartial)||excludedPairs.some(({color,subject})=>
      index.subjects.some(o=>o.colors.includes(color)&&matchQueryFormsAgainstWords(subject,o.names)>=0.9) ||
      index.noteLines.some(l=>(' '+l+' ').includes(' '+color+' '+subject+' '))) ||
      exclusions.some(t=>{
        if(t==='person' && index.noteCounts.has(t))return index.noteCounts.get(t)!>0;
        if(t==='person' && index.describedPeople)return index.describedPeople.total>0;
        return matchQueryFormsAgainstWords(t,all)>0;
      }) ||
      phrases.some(p=>p==='  '||!fields.some(field=>field.includes(p)));
    if(!evidence || excludedHit){
      details[id]={excludedHit:true,score:0,reasons:[]};
      continue;
    }
    if(!evidence.corrected&&a.everydayPhrases?.length && primary.length>=2 && !phrases.length &&
        !exclusions.length && !excludedPairs.length && a.everydayPhrases.some(phrase =>
          extractWords(phrase).join(' ')===parsed.positiveQuery)){
      const score=primary.length*3+evidence.bonus;
      details[id]={score,excludedHit:false,reasons:['Sökfras i bildanalysen']};
      maxScore=Math.max(maxScore,score);
      continue;
    }
    const reasons=new Set<string>();
    let score=phrases.length*6+evidence.bonus;
    if(evidence.corrected)reasons.add('Egen beskrivning');
    if(phrases.length)reasons.add('Exakt fras');
    if(evidence.bonus>0)reasons.add('Objektdetaljer');
    let missing=0, hardMiss=false;
    for(const token of primary){
      const number=quantities.get(token) || token;
      const isDate=months.includes(token) || /^(vinter|sommar|höst|vår)$/.test(token) || /^(19|20)\d\d$/.test(token) && !ocrFocused;
      const counted=evidence.bound.has(token);
      const signal: [number,string][] = isDate && dateWords.length ?
        [[dateWords.includes(token)?3:0,'Datum']] : [
          [matchQueryFormsAgainstWords(token,notes)*3.6,'Egen beskrivning'],
          [matchQueryFormsAgainstWords(token,title)*3.2,'Huvudmotiv'],
          [matchQueryFormsAgainstWords(token,objectWords)*2.9,'Objekt'],
          [matchQueryFormsAgainstWords(token,tags)*2.5,'Tagg'],
          [matchQueryFormsAgainstWords(token,ocr)*(ocrFocused?4.5:2.6),'OCR-text'],
          [matchQueryFormsAgainstWords(token,body)*1.5,'Beskrivning'],
          [counted?3:0,'Antal']
        ];
      const [best,reason]=signal.reduce((x,y)=>x[0]>=y[0]?x:y);
      if(best>0){
        // Repeating a word in many fields cannot compensate for a missing subject.
        score+=best+0.12*(signal.filter(([v])=>v>0).length-1);
        reasons.add(reason);
      }else{
        missing++;
        if(isDate || KNOWN_COLOR_TOKENS.has(token) || /\d/.test(number) ||
          parsed.requiredMediaTypes.includes(token))hardMiss=true;
      }
    }
    // Expansion is supporting evidence, never a stand-alone lexical match.
    const support=expansions.filter(t=>matchQueryFormsAgainstWords(t,all)>=0.9).length;
    if(missing && mode==='context' && score>0){
      // A question can contain verbs that are not in the photo index.
      score*=(primary.length-missing)/primary.length;
    }else if(missing){
      const anchored=primary.length===1 || (missing===1 && primary.length>missing);
      details[id]={score:0,excludedHit:hardMiss||!anchored,reasons:[],
        semanticFloor:support?0.57:0.68};
      continue;
    }
    score+=Math.min(0.65,support*0.18);
    if(!primary.length&&!phrases.length){score=1;reasons.add('Uteslutning')}
    // Keep an owner correction visible even when object, date and colour
    // would otherwise fill all three labels before reaching the count.
    const labels=[...reasons];
    if(labels.indexOf('Egen beskrivning')>=3)labels[2]='Egen beskrivning';
    details[id]={score,excludedHit:false,reasons:labels.slice(0,3)};
    maxScore=Math.max(maxScore,score);
  }
  for(const detail of Object.values(details)){
    if(detail.score>0)detail.score=Number((detail.score/maxScore).toFixed(4));
    // When the library contains full matches, keep partial semantic suggestions out.
    if(maxScore>0 && detail.semanticFloor)detail.excludedHit=true;
  }
  return details;
}

// Word-boundary aware lexical scoring (simulates SQLite FTS5 BM25 normalized score)
export function computeLexicalScores(
  query: string,
  assets: IndexedAsset[],
  intentHints?: SearchIntentHints,
  mode: 'search' | 'context' = 'search'
): Record<string, number> {
  const details = computeLexicalDetails(query, assets, intentHints, mode);
  const result: Record<string, number> = {};
  for (const [id, info] of Object.entries(details)) {
    if (!info.excludedHit && info.score > 0) {
      result[id] = info.score;
    }
  }
  return result;
}

// Hybrid Ranker combining vector cosine similarity and calibrated lexical score
export function rankSearchResults(
  queryVector: number[],
  candidates: Array<{ id: string; vector: number[] }>,
  lexical: Record<string, number>,
  options: RankingOptions = DEFAULT_RANKING_OPTIONS,
  lexicalDetails?: Record<string, LexicalScoreDetail>
): SearchResult[] {
  const q = normalizeVector(queryVector);
  const scored: SearchResult[] = [];

  for (const c of candidates) {
    if (c.vector.length !== q.length) continue;
    const detail = lexicalDetails?.[c.id];
    if (detail?.excludedHit) continue;

    const s = Math.max(0, dotProduct(q, normalizeVector(c.vector)));
    if (!Number.isFinite(s)) continue;
    const l = lexical[c.id] ?? detail?.score ?? 0;

    // Allow lexical hits with decent semantic support, or strong pure semantic matches
    if (lexicalDetails && !detail && !l) continue;
    if (s < Math.max(options.minSemantic,detail?.semanticFloor || 0) && !l) continue;

    const corroborationBonus = s >= 0.48 && l >= 0.5 ? 0.05 : 0;
    const combinedScore = Math.min(1, Math.max(l * 0.76,
      options.semanticWeight * s + (1 - options.semanticWeight) * l + corroborationBonus));

    const reasons = [...(detail?.reasons || [])];
    if (s >= 0.6 && !reasons.some((r) => r.startsWith('Semantisk'))) {
      reasons.push('Hög visuell likhet');
    }

    const confidenceLabel: ConfidenceLabel =
      l > 0 && (combinedScore >= 0.78 || (l >= 0.85 && s >= 0.5))
        ? 'Exakt träff'
        : combinedScore >= 0.6
        ? 'Hög relevans'
        : 'Semantisk träff';

    scored.push({
      id: c.id,
      semantic: s,
      lexical: l,
      score: combinedScore,
      matchReasons: reasons.slice(0, 3),
      confidenceLabel,
    });
  }

  if (scored.length === 0) return [];

  const topScore = Math.max(...scored.map((r) => r.score));
  return scored
    .filter((r) => topScore - r.score <= options.maxGapFromTop || r.lexical >= 0.65)
    .sort((a, b) => b.score - a.score)
    .slice(0, options.limit);
}

export interface SimilarAssetMatch {
  asset: IndexedAsset;
  similarity: number;
  sharedSignals: string[];
}

export function findSimilarAssets(
  targetId: string,
  assets: IndexedAsset[],
  limit = 4
): SimilarAssetMatch[] {
  const target = assets.find((a) => a.localIdentifier === targetId);
  if (!target) return [];

  const targetVec =
    target.embedding && target.embedding.length > 0 ? normalizeVector(target.embedding) : null;
  const targetSignals = new Set([
    ...(target.analysis?.tags || []).map((t) => t.toLowerCase()),
    ...(target.analysis?.scene || []).map((s) => s.toLowerCase()),
    ...(target.analysis?.dominantColors || []).map((c) => c.toLowerCase()),
    ...(target.analysis?.objects || []).map((o) => o.name.toLowerCase()),
  ]);

  const matches: SimilarAssetMatch[] = [];

  for (const candidate of assets) {
    if (candidate.localIdentifier === targetId) continue;

    const candSignals = new Set([
      ...(candidate.analysis?.tags || []).map((t) => t.toLowerCase()),
      ...(candidate.analysis?.scene || []).map((s) => s.toLowerCase()),
      ...(candidate.analysis?.dominantColors || []).map((c) => c.toLowerCase()),
      ...(candidate.analysis?.objects || []).map((o) => o.name.toLowerCase()),
    ]);

    const sharedSignals: string[] = [];
    targetSignals.forEach((sig) => {
      if (candSignals.has(sig)) sharedSignals.push(sig);
    });

    const unionSize = new Set([...targetSignals, ...candSignals]).size;
    const jaccard = unionSize > 0 ? sharedSignals.length / unionSize : 0;
    const sameCategoryBonus =
      target.albumCategory && candidate.albumCategory === target.albumCategory ? 0.12 : 0;

    let sim = 0;
    if (targetVec && candidate.embedding && candidate.embedding.length === targetVec.length) {
      const vecSim = Math.max(0, dotProduct(targetVec, normalizeVector(candidate.embedding)));
      sim = 0.78 * vecSim + 0.22 * Math.min(1, jaccard * 2 + sameCategoryBonus);
    } else {
      sim = Math.min(0.95, jaccard * 1.4 + sameCategoryBonus);
    }

    if (sim > 0.15) {
      matches.push({
        asset: candidate,
        similarity: Number(sim.toFixed(4)),
        sharedSignals: sharedSignals.slice(0, 3),
      });
    }
  }

  return matches.sort((a, b) => b.similarity - a.similarity).slice(0, limit);
}

export interface LibraryInsights {
  total: number;
  indexed: number;
  pending: number;
  failed: number;
  withVectors: number;
  withOcr: number;
  favoriteCount: number;
  userUploadCount: number;
  duplicateGroupsCount: number;
  avgConfidence: number;
  topColors: Array<{ color: string; count: number }>;
  topCategories: Array<{ category: string; count: number }>;
}

export function computeLibraryInsights(assets: IndexedAsset[]): LibraryInsights {
  let indexed = 0;
  let pending = 0;
  let failed = 0;
  let withVectors = 0;
  let withOcr = 0;
  let favoriteCount = 0;
  let userUploadCount = 0;
  let confidenceSum = 0;
  let confidenceCount = 0;
  const dupGroups = new Set<string>();
  const colorCounts = new Map<string, number>();
  const categoryCounts = new Map<string, number>();

  for (const asset of assets) {
    if (asset.status === 'indexed') indexed++;
    else if (asset.status === 'pending') pending++;
    else if (asset.status === 'failed') failed++;

    if (asset.embedding && asset.embedding.length > 0) withVectors++;
    if ((asset.ocrText || '').trim().length > 0) withOcr++;
    if (asset.isFavorite) favoriteCount++;
    if (asset.isUserUpload) userUploadCount++;
    if (asset.duplicateGroup) dupGroups.add(asset.duplicateGroup);

    if (typeof asset.analysis?.confidence?.overall === 'number') {
      confidenceSum += asset.analysis.confidence.overall;
      confidenceCount++;
    }

    for (const color of asset.analysis?.dominantColors || []) {
      const normalized = color.trim().toLowerCase();
      if (normalized) {
        colorCounts.set(normalized, (colorCounts.get(normalized) || 0) + 1);
      }
    }

    const cat = asset.albumCategory || 'Övrigt';
    categoryCounts.set(cat, (categoryCounts.get(cat) || 0) + 1);
  }

  const topColors = Array.from(colorCounts.entries())
    .map(([color, count]) => ({ color, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const topCategories = Array.from(categoryCounts.entries())
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count);

  return {
    total: assets.length,
    indexed,
    pending,
    failed,
    withVectors,
    withOcr,
    favoriteCount,
    userUploadCount,
    duplicateGroupsCount: dupGroups.size,
    avgConfidence: confidenceCount > 0 ? Number((confidenceSum / confidenceCount).toFixed(3)) : 0,
    topColors,
    topCategories,
  };
}

/**
 * Ranks all indexed library assets against a multimodal query image vector (reverse visual search).
 */
export function rankByReferenceImageVector(
  queryVector: number[],
  assets: IndexedAsset[],
  options?: { excludeId?: string; limit?: number; minSimilarity?: number }
): SearchResult[] {
  const q = normalizeVector(queryVector);
  const limit = options?.limit ?? 120;
  const minSimilarity = options?.minSimilarity ?? 0.48;
  const results: SearchResult[] = [];

  for (const asset of assets) {
    if (options?.excludeId && asset.localIdentifier === options.excludeId) continue;
    if (!asset.embedding || asset.embedding.length !== q.length) continue;

    const sim = Math.max(0, dotProduct(q, normalizeVector(asset.embedding)));
    if (sim < minSimilarity) continue;

    const confidenceLabel: ConfidenceLabel =
      sim >= 0.8 ? 'Exakt träff' : sim >= 0.65 ? 'Hög relevans' : 'Semantisk träff';

    results.push({
      id: asset.localIdentifier,
      semantic: Number(sim.toFixed(4)),
      lexical: 0,
      score: Number(sim.toFixed(4)),
      matchReasons: ['Visuell vektorlikhet'],
      confidenceLabel,
    });
  }

  return results.sort((a, b) => b.score - a.score).slice(0, limit);
}

export interface DuplicateCluster {
  clusterId: string;
  similarity: number;
  assets: IndexedAsset[];
  source: 'preset' | 'vector';
}

/**
 * Finds near-duplicate clusters across any size photo library by combining explicit
 * burst/duplicate groups and high-similarity vector neighbors (>= threshold).
 */
export function findPotentialDuplicateClusters(
  assets: IndexedAsset[],
  similarityThreshold = 0.91
): DuplicateCluster[] {
  const clusters: DuplicateCluster[] = [];
  const assignedIds = new Set<string>();

  // 1. Explicit burst/duplicate groups
  const presetMap = new Map<string, IndexedAsset[]>();
  for (const asset of assets) {
    if (asset.duplicateGroup) {
      if (!presetMap.has(asset.duplicateGroup)) presetMap.set(asset.duplicateGroup, []);
      presetMap.get(asset.duplicateGroup)!.push(asset);
    }
  }
  for (const [groupId, groupAssets] of presetMap.entries()) {
    if (groupAssets.length > 1) {
      groupAssets.forEach((a) => assignedIds.add(a.localIdentifier));
      clusters.push({
        clusterId: groupId,
        similarity: groupId.startsWith('sha256-') ? 1 : 0.96,
        assets: groupAssets,
        source: 'preset',
      });
    }
  }

  // 2. Vector-based near-duplicate detection across remaining photos
  const vectorized = assets.filter(
    (a) => !assignedIds.has(a.localIdentifier) && a.embedding && a.embedding.length > 0
  );
  const normalizedMap = new Map<string, number[]>();
  for (const a of vectorized) {
    normalizedMap.set(a.localIdentifier, normalizeVector(a.embedding!));
  }

  for (let i = 0; i < vectorized.length; i++) {
    const seed = vectorized[i];
    if (assignedIds.has(seed.localIdentifier)) continue;
    const seedVec = normalizedMap.get(seed.localIdentifier)!;
    const group: IndexedAsset[] = [seed];
    let simSum = 0;

    for (let j = i + 1; j < vectorized.length; j++) {
      const cand = vectorized[j];
      if (assignedIds.has(cand.localIdentifier)) continue;
      const candVec = normalizedMap.get(cand.localIdentifier)!;
      if (candVec.length !== seedVec.length) continue;
      const sim = dotProduct(seedVec, candVec);
      const left = seed.analysis?.tags || [], right = cand.analysis?.tags || [];
      if (sim >= similarityThreshold && (!left.length || !right.length || computeTagSimilarity(left,right)>=0.25)) {
        group.push(cand);
        simSum += sim;
      }
    }

    if (group.length > 1) {
      group.forEach((a) => assignedIds.add(a.localIdentifier));
      clusters.push({
        clusterId: `auto-dup-${seed.localIdentifier}`,
        similarity: Number((simSum / (group.length - 1)).toFixed(3)),
        assets: group,
        source: 'vector',
      });
    }
  }

  return clusters;
}

export interface LibrarySpaceStats {
  library: PhotoLibrarySpace;
  total: number;
  indexed: number;
  withOcr: number;
  withVectors: number;
}

export function computeLibraryBreakdown(
  assets: IndexedAsset[],
  libraries: PhotoLibrarySpace[]
): LibrarySpaceStats[] {
  return libraries.map((lib) => {
    const subset = filterAssetsByLibrary(assets, lib.id);
    return {
      library: lib,
      total: subset.length,
      indexed: subset.filter((a) => a.status === 'indexed').length,
      withOcr: subset.filter((a) => (a.ocrText || '').trim().length > 0).length,
      withVectors: subset.filter((a) => a.embedding && a.embedding.length > 0).length,
    };
  });
}


// Calculate Jaccard similarity between two tag sets (0.0 to 1.0)
export function computeTagSimilarity(tagsA: string[], tagsB: string[]): number {
  if (!tagsA.length || !tagsB.length) return 0;
  
  const setA = new Set(tagsA.map(t => t.toLowerCase().trim()));
  const setB = new Set(tagsB.map(t => t.toLowerCase().trim()));

  let intersectionCount = 0;
  for (const t of setA) {
    if (setB.has(t)) {
      intersectionCount++;
    }
  }

  const unionSize = new Set([...setA, ...setB]).size;
  if (unionSize === 0) return 0;

  return intersectionCount / unionSize;
}
