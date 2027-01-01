import {expandSwedishQueryToken, extractWords, parseSearchQuery} from './picfinderEngine';
import {equivalents, subjectTerms} from './photoVocabulary';
import {peoplePhrases} from './peopleQuery';
import {MAX_CANDIDATES, MAX_INDEX_BYTES, summary, type PhotoDescription} from './photoDescriptions';

// Contextual associations only influence the shortlist. They are never
// evidence for a final hit or a reason to reject the other photos.
const related = new Map<string, string>();
for (const group of [
  'vintermatch ishockey ishockeyspelare hockey hockeymatch hockeyspelare isrink ishall rink puck',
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
  'hav havet kust kusten ocean sea coast seaside',
  'kväll kvällen kvällsljus skymning dusk evening twilight',
  'skridskor skridsko skridskorna skates skate isskridskor hockeyskridskor',
  'stämning atmosfär mood atmosphere',
  'fridfull stillsam lugn rofylld peaceful calm tranquil serene',
  'vänner vännerna kompisar kompisarna sällskap friends group',
  'mysig mysigt mysiga ombonad cozy cosy gezellig gemytlig',
  'utomhus ute utomhusbild utomhusfoto outside outdoors outdoor',
  'soligt sol solen solsken solig solljus sunny sunshine sunlight',
  'mörk mörka mörkt skumt mörker dark dim nattbild',
  'vatten vattnet water waterfront',
  'mat måltid käk middagsmat food meal lunch middag dinner',
  'fika fikade kaffe coffee fikastund café cafe',
  'närbild närbilder detaljbild closeup makro macro',
  'spegelselfie spegelbild mirrorselfie',
  'självporträtt selfie selfies selfiefoto',
  'katter katt kattunge cat cats kitten',
  'snö snön snöig snöigt snowy snow',
  'träning tränar tränade träningspass gym workout practice',
  'match matchen tävling game tournament',
  'vintermatch pucken hockeypuck',
  'is isen ice',
  'vintermatch icehall',
  'sjövatten sjökant sjökanten lakefront',
  'resa resan semester semestern vacation trip',
  'myser hängde hänger häng umgås umgicks umgänge',
  'blå blue', 'vit white', 'svart black', 'gul yellow', 'grön green', 'röd red',
  'två two 2', 'tre three 3', 'fyra four 4', 'fem five 5', 'sex six 6', 'sju seven 7',
  'åtta eight 8', 'nio nine 9', 'tio ten 10',
]) {
  const [key, ...words] = group.split(' ');
  for (const word of [key, ...words]) related.set(word, key);
}
const filler = new Set(('hitta visa visas alla min mitt mina bild bilden bilder bilderna foto fotot där vi jag det är vid med på från och om som en ett i till den av eller ' +
  'syns synlig synliga bara find show the a an picture photo where of at on by in and or with visible only').split(' '));
export function concepts(word: string) {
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
    doc.objects_and_details, doc.setting_and_time, doc.category_and_mood,
    // V3 phrases and conceptual neighbours can suggest retrieval candidates.
    // They alone cannot prove a fact in the offline result list.
    ...('everyday_user_phrasings_sv' in document ? [] : doc.search_keywords)].join(' ');
}
function ranker(query: string) {
  const {positiveQuery, excludedTerms, exactPhrases, ocrFocused} = parseSearchQuery(query);
  const cache = new Map<string,string[]>();
  const formsOf = (word: string) => {
    const known = cache.get(word);
    if (known) return known;
    const result = concepts(word);
    if (cache.size < 12000) cache.set(word, result);
    return result;
  };
  const terms = [...new Set(extractWords(peoplePhrases(positiveQuery)).filter(w => !filler.has(w)))].map(formsOf);
  const negatives = excludedTerms.map(formsOf);
  const quoted = exactPhrases.map(p => ' ' + extractWords(p).join(' ') + ' ');
  const positions = new Map<string, number[]>();
  terms.forEach((group, i) => group.forEach(token => positions.set(token, [...(positions.get(token) || []), i])));
  const wantsText = ocrFocused || terms.some(group => group.includes('kvitto'));
  return (doc: PhotoDescription) => {
    const d = summary(doc);
    const fields = [d.full_description_sv, d.full_description_en, d.people_and_subjects,
      d.objects_and_details, d.setting_and_time, d.category_and_mood, ...("everyday_user_phrasings_sv" in doc ? doc.everyday_user_phrasings_sv : []), ...d.search_keywords, d.visible_text_ocr];
    const text = fields.join(' ').toLowerCase().normalize('NFC');
    const words = new Set<string>(), forms = new Set<string>(), ocr = new Set<string>();
    const pairs = new Set<number>();
    let exact = 0;
    for (let i = 0; i < fields.length; i++) {
      const printed = i === fields.length - 1;
      const tokens = extractWords(fields[i]);
      if (quoted.length) {
        const joined = ' ' + tokens.join(' ') + ' ';
        exact = Math.max(exact, quoted.filter(p => joined.includes(p)).length * (printed ? 50 : 32));
      }
      // Reward adjacent concepts in a single field. Scattered words from
      // unrelated people, colours or enumerated keywords earn no pair bonus.
      let previous: number[] = [];
      for (const word of tokens) {
        words.add(word);
        if (filler.has(word)) continue;
        const current: number[] = [];
        for (const token of formsOf(word)) {
          forms.add(token);
          if (printed) ocr.add(token);
          for (const index of positions.get(token) ?? []) {
            if (previous.includes(index - 1)) pairs.add(index);
            current.push(index);
          }
        }
        previous = current;
      }
    }
    let score = 0;
    for (const group of terms) {
      if (words.has(group[0])) score += 12;
      else if (group.some(t => forms.has(t))) score += 10;
      else if (group.some(t => t.length >= 5 && text.includes(t))) score += 5;
      if ((wantsText || /\d/.test(group[0])) && group.some(t => ocr.has(t))) score += 15;
    }
    for (const group of negatives) if (group.some(t => forms.has(t))) score -= 12;
    return score + exact + pairs.size * 8;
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
