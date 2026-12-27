// Shared by the phone, IndexedDB and the server. No images, notes or device
// metadata are permitted in a search document.
export const textLimits = {
  full_description_sv: 3500,
  full_description_en: 3500,
  people_and_subjects: 2400,
  objects_and_details: 2800,
  setting_and_time: 1200,
  visible_text_ocr: 12000,
  category_and_mood: 700,
} as const;
export type LegacyDescription = Record<keyof typeof textLimits, string> & {
  image_id: string;
  search_keywords: string[];
};
export type AstraMode = 'persistent' | 'xhigh';
export const deepLimits = {
  deep_scene_description_sv: 6000,
  deep_scene_description_en: 6000,
  foreground_and_background_details: 4500,
  people_and_appearance: 4000,
  all_visible_text_ocr: 16000,
  place_weather_and_time: 1800,
  colors_and_visual_style: 1800,
} as const;
export type DeepDescription = Record<keyof typeof deepLimits, string> & {
  image_id: string;
  exhaustive_search_terms: string[];
};
export type PhotoDescription = LegacyDescription | DeepDescription;
const deepFields = ['image_id', ...Object.keys(deepLimits), 'exhaustive_search_terms'];

// Read only the explicit count line, never numbers printed on clothes or in OCR.
export function describedPeople(doc: PhotoDescription) {
  const text = summary(doc).people_and_subjects;
  const counts = /^\s*(\d{1,4}) person(?:er)? totalt, varav (\d{1,4}) delvis synliga?\b/i.exec(text);
  if (!counts || Number(counts[2]) > Number(counts[1])) return;
  return {total: Number(counts[1]), partial: Number(counts[2])};
}

// Keep original documents intact on disk and on the wire, including v1 imports.
export function summary(doc: PhotoDescription): LegacyDescription {
  if ('full_description_sv' in doc) return doc;
  return {
    image_id: doc.image_id, full_description_sv: doc.deep_scene_description_sv,
    full_description_en: doc.deep_scene_description_en, people_and_subjects: doc.people_and_appearance,
    objects_and_details: doc.foreground_and_background_details, setting_and_time: doc.place_weather_and_time,
    visible_text_ocr: doc.all_visible_text_ocr, category_and_mood: doc.colors_and_visual_style,
    search_keywords: doc.exhaustive_search_terms,
  };
}
export interface PhotoMatch {
  image_id: string;
  relevance_score: number;
  match_reason_sv: string;
}

export const MIN_RELEVANCE = 70;
export const MAX_CANDIDATES = 128;
export const MAX_INDEX_BYTES = 192 * 1024;
export const MAX_QUERY = 500;
export const MAX_REASON = 140;
export const MAX_KEYWORD = 80;
export const MAX_EDGE = 2048;
const fields = ['image_id', ...Object.keys(textLimits), 'search_keywords'];
const matchFields = ['image_id', 'relevance_score', 'match_reason_sv'];

export function exactKeys(v: unknown, fields: string[]): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
    && Object.keys(v).length === fields.length && fields.every(k => Object.hasOwn(v, k));
}
export function validImageId(v: unknown): v is string {
  return typeof v === 'string' && /^[a-zA-Z0-9_-]{1,96}$/.test(v);
}
function validText(v: unknown, limit: number, optional = false): v is string {
  return typeof v === 'string' && (optional || !!v.trim()) && v.length <= limit;
}
export function isDeepDescription(v: unknown, expected?: string): v is DeepDescription {
  if (!exactKeys(v, deepFields) || !validImageId(v.image_id)
      || (expected !== undefined && v.image_id !== expected)) return false;
  if (!Object.entries(deepLimits).every(([key, limit]) =>
    validText(v[key], limit, key === 'all_visible_text_ocr'))) return false;
  const keys = v.exhaustive_search_terms;
  return Array.isArray(keys) && keys.length >= 30 && keys.length <= 50
    && keys.every(k => validText(k, MAX_KEYWORD))
    && new Set(keys.map(k => k.trim().replace(/\s+/g,' ').toLowerCase().normalize('NFC'))).size === keys.length;
}
export function isPhotoDescription(v: unknown, expected?: string): v is PhotoDescription {
  if (isDeepDescription(v, expected)) return true;
  if (!exactKeys(v, fields) || !validImageId(v.image_id)
      || (expected !== undefined && v.image_id !== expected)) return false;
  if (!Object.entries(textLimits).every(([key, limit]) =>
    validText(v[key], limit, key === 'visible_text_ocr'))) return false;
  const keys = v.search_keywords;
  return Array.isArray(keys) && keys.length >= 15 && keys.length <= 30
    && keys.every(k => validText(k, MAX_KEYWORD))
    && new Set(keys.map(k => k.trim().toLowerCase().normalize('NFC'))).size === keys.length;
}

// Reject the whole response on protocol errors. A malformed response must
// never look like a successful search with no results.
export function readPhotoMatches(raw: unknown, ids: Set<string>): PhotoMatch[] {
  const seen = new Set<string>();
  const matches: PhotoMatch[] = [];
  if (!Array.isArray(raw) || raw.length > ids.size) throw new Error('Invalid result list');
  for (const row of raw) {
    if (!exactKeys(row, matchFields)) throw new Error('Invalid result fields');
    const {image_id, relevance_score, match_reason_sv} = row;
    if (!validImageId(image_id) || !ids.has(image_id) || seen.has(image_id)
        || typeof relevance_score !== 'number' || !Number.isInteger(relevance_score)
        || relevance_score < 0 || relevance_score > 100 || !validText(match_reason_sv, MAX_REASON)) {
      throw new Error('Invalid result');
    }
    seen.add(image_id);
    if (relevance_score >= MIN_RELEVANCE) {
      matches.push({image_id, relevance_score, match_reason_sv: match_reason_sv.trim()});
    }
  }
  return matches.sort((a, b) => b.relevance_score - a.relevance_score);
}

export function validSearchBody(v: unknown): v is {query: string; descriptions: PhotoDescription[]} {
  if (!exactKeys(v, ['query', 'descriptions']) || !validText(v.query, MAX_QUERY)) return false;
  const docs = v.descriptions;
  return Array.isArray(docs) && docs.length > 0 && docs.length <= MAX_CANDIDATES
    && docs.every(d => isPhotoDescription(d)) && new Set(docs.map(d => d.image_id)).size === docs.length
    && new TextEncoder().encode(JSON.stringify(docs)).length <= MAX_INDEX_BYTES;
}
