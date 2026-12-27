import {expandSwedishQueryToken, extractWords, parseSearchQuery} from './picfinderEngine';
import {equivalents, subjectTerms} from './photoVocabulary';
import {MAX_CANDIDATES, MAX_INDEX_BYTES, summary, type PhotoDescription} from './photoDescriptions';

// Contextual associations only influence the shortlist. They are never
// evidence for a final hit or a reason to reject the other photos.
const related = new Map<string, string>();
for (const group of [
  'vintermatch ishockey ishockeyspelare hockey hockeymatch hockeyspelare isrink ishall skridskor rink puck',
  'grilla grill grillar grillade grillning barbecue barbeque bbq grilling cookout',
  'sjö sjön sjöstrand sjöutsikt insjö lake lakeside lakeshore',
  'solnedgång kvällssol skymning sunset sundown dusk',
  'kvitto kvitton kvittot butikskvitto kassakvitto receipt receipts',
  'mataffär matbutik livsmedelsbutik livsmedel supermarket grocery groceries ica coop willys',
  'skogsväg skog skogen grusväg skogsbilväg forest woodland woods',
  'delvis skymd beskuren bildkant partly partially occluded cropped',
  'bakgrund bakgrunden bakom background behind distant',
  'förgrund förgrunden framför foreground front',
  'keps kepsen baseballkeps cap baseballcap',
  'havet hav havet kust kusten ocean sea coast seaside',
  'kväll kvällen kvällsljus skymning dusk evening twilight',
  'skridskor skridsko skridskorna skates skate isskridskor hockeyskridskor',
  'stämning atmosfär mood atmosphere',
  'fridfull stillsam lugn rofylld peaceful calm tranquil serene',
  'vänner vännerna kompisar kompisarna sällskap friends group',
]) {
  const [key, ...words] = group.split(' ');
  for (const word of [key, ...words]) related.set(word, key);
}
const filler = new Set(('hitta visa visas alla min mitt mina bild bilden bilder bilderna foto fotot där vi jag det är vid med på från och om som en ett i till den av eller ' +
  'find show the a an picture photo where of at on by in and or with').split(' '));
function concepts(word: string) {
  const forms = new Set<string>();
  for (const token of expandSwedishQueryToken(word)) {
    const canonical = equivalents.get(token) ?? token;
    for (const form of [token, ...subjectTerms(canonical)]) {
      forms.add(form);
      if (related.has(form)) forms.add(related.get(form)!);
    }
  }
  return [...forms];
}
export function descriptionBody(document: PhotoDescription) {
  const doc = summary(document);
  return [doc.full_description_sv, doc.full_description_en, doc.people_and_subjects,
    doc.objects_and_details, doc.setting_and_time, doc.category_and_mood, ...doc.search_keywords].join(' ');
}
function ranker(query: string) {
  const {positiveQuery, excludedTerms, exactPhrases} = parseSearchQuery(query);
  const terms = [...new Set(extractWords(positiveQuery).filter(w => !filler.has(w)))].map(concepts);
  const negatives = excludedTerms.map(concepts);
  return (doc: PhotoDescription) => {
    const text = (descriptionBody(doc) + ' ' + summary(doc).visible_text_ocr).toLowerCase().normalize('NFC');
    const words = new Set(extractWords(text));
    const forms = new Set([...words].flatMap(concepts));
    let score = 0;
    for (const group of terms) {
      if (words.has(group[0])) score += 12;
      else if (group.some(t => forms.has(t))) score += 9;
      else if (group.some(t => t.length >= 5 && text.includes(t))) score += 5;
    }
    for (const phrase of exactPhrases) if (text.includes(phrase)) score += 30;
    for (const group of negatives) if (group.some(t => words.has(t))) score -= 12;
    return score;
  };
}

export function selectPhotoCandidates(query: string, docs: PhotoDescription[]): PhotoDescription[] {
  const encoder = new TextEncoder();
  const cost = (doc: PhotoDescription) => encoder.encode(JSON.stringify(doc)).length + 1;
  if (docs.length <= MAX_CANDIDATES && 2 + docs.reduce((n, d) => n + cost(d), 0) <= MAX_INDEX_BYTES) return docs;
  const score = ranker(query);
  const sorted = docs.map(doc => ({doc, score: score(doc)})).sort((a, b) => b.score - a.score);
  const selected: PhotoDescription[] = [];
  let left = MAX_INDEX_BYTES - 2;
  // Sample tied ranks across the timeline instead of always choosing the
  // first 128 recent photos for an unfamiliar expression.
  for (let start = 0; start < sorted.length && selected.length < MAX_CANDIDATES;) {
    let end = start + 1;
    while (end < sorted.length && sorted[end].score === sorted[start].score) end++;
    const count = end - start;
    const stride = Math.max(1, Math.ceil(count / (MAX_CANDIDATES - selected.length)));
    for (let offset = 0; offset < stride && selected.length < MAX_CANDIDATES; offset++) {
      for (let i = start + offset; i < end && selected.length < MAX_CANDIDATES; i += stride) {
        const doc = sorted[i].doc;
        const size = cost(doc);
        if (size > left) continue;
        selected.push(doc);
        left -= size;
      }
    }
    start = end;
  }
  return selected;
}
