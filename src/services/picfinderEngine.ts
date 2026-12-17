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
  suggestedTitle?: string;
  primarySubject?: string;
  description: string;
  mediaType: string;
  objects: DetectedObject[];
  relations: string[];
  scene: string[];
  activities?: string[];
  dominantColors?: string[];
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
  intentMeta?: SearchIntentHints;
}

export interface ParsedSearchQuery {
  positiveQuery: string;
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

  if (t.length >= 4 && COLOR_CANONICAL[t]) {
    forms.add(COLOR_CANONICAL[t]);
  } else if (COLOR_CANONICAL[t]) {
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
  const query = (rawQuery || '').trim();
  const exactPhrases: string[] = [];
  let working = query.replace(/"([^"]{2,80})"/g, (_m, phrase) => {
    const clean = phrase.trim();
    if (clean) exactPhrases.push(clean.toLowerCase());
    return ` ${clean} `;
  });

  const excludedTerms: string[] = [];
  // Match Swedish negation markers: "utan X", "inte X", "ej X", or "-word"
  working = working.replace(/\b(?:utan|inte|ej)\s+([\p{L}\p{N}-]{2,30})/giu, (_m, term) => {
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

  const positiveQuery = words.join(' ').trim() || query;
  const ocrFocused = OCR_FOCUS_PATTERN.test(query) || exactPhrases.length > 0;

  return {
    positiveQuery,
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

function matchQueryFormsAgainstWords(token: string, words: string[]): number {
  const forms = expandSwedishQueryToken(token);
  let best = 0;
  for (const form of forms) {
    const weight = form === token ? 1.0 : 0.9;
    best = Math.max(best, matchTokenAgainstWords(form, words) * weight);
  }
  return best;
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
}

export function computeLexicalDetails(
  query: string,
  assets: IndexedAsset[],
  intentHints?: SearchIntentHints
): Record<string, LexicalScoreDetail> {
  const parsed = parseSearchQuery(query);
  const primaryTokens = extractWords(parsed.positiveQuery).filter((w) => w.length > 1);
  const expandedTokens = (intentHints?.expandedTerms || [])
    .flatMap((term) => extractWords(term))
    .filter((w) => w.length > 1 && !primaryTokens.includes(w));

  const allExcluded = Array.from(
    new Set([...parsed.excludedTerms, ...(intentHints?.excludedTerms || []).map((t) => t.toLowerCase())])
  );
  const targetColors = Array.from(
    new Set([...parsed.requiredColors, ...(intentHints?.requiredColors || []).map((c) => COLOR_CANONICAL[c.toLowerCase()] || c.toLowerCase())])
  );
  const targetMedia = Array.from(
    new Set([...parsed.requiredMediaTypes, ...(intentHints?.requiredMediaTypes || []).map((m) => m.toLowerCase())])
  );
  const ocrFocused = Boolean(parsed.ocrFocused || intentHints?.ocrFocused);

  if (primaryTokens.length === 0 && expandedTokens.length === 0 && parsed.exactPhrases.length === 0) {
    return {};
  }

  const rawEntries: Array<{
    id: string;
    rawScore: number;
    reasons: string[];
    excludedHit: boolean;
  }> = [];

  for (const asset of assets) {
    if (asset.status === 'failed' && !asset.analysis && !asset.title) continue;
    if (asset.status !== 'indexed' && !asset.analysis && !asset.descriptionText && !asset.ocrText && !asset.title) continue;

    const ocrCombined = [asset.ocrText || '', asset.analysis?.visibleText || ''].join(' ').trim();
    const titleWords = extractWords(asset.title || '');
    const subjectWords = extractWords(asset.analysis?.primarySubject || '');
    const ocrWords = extractWords(ocrCombined);
    const colorWords = extractWords((asset.analysis?.dominantColors || []).join(' '));
    const assetMediaType = (asset.analysis?.mediaType || asset.mediaType || '').toLowerCase();
    const createdDate = asset.creationDate ? new Date(asset.creationDate) : null;
    const validDate = createdDate && !Number.isNaN(createdDate.getTime()) ? createdDate : null;
    const svMonthNames = [
      'januari', 'februari', 'mars', 'april', 'maj', 'juni',
      'juli', 'augusti', 'september', 'oktober', 'november', 'december',
    ];
    const dateWords = validDate
      ? `${getSeason(validDate)} ${svMonthNames[validDate.getMonth()]} ${validDate.getFullYear()}`
      : '';
    const tagWords = extractWords([
      ...(asset.analysis?.tags || []),
      ...(asset.analysis?.dominantColors || []),
      assetMediaType,
      asset.personOrPet || '',
      asset.albumCategory || '',
      dateWords,
    ].join(' '));
    const objectWords = extractWords(
      (asset.analysis?.objects || [])
        .flatMap((o) => [o.name, ...(o.attributes || [])])
        .join(' ')
    );
    const bodyWords = extractWords(
      [
        asset.descriptionText || '',
        asset.analysis?.description || '',
        ...(asset.analysis?.scene || []),
        ...(asset.analysis?.relations || []),
      ].join(' ')
    );

    const allAssetWords = [
      ...titleWords,
      ...subjectWords,
      ...ocrWords,
      ...tagWords,
      ...objectWords,
      ...bodyWords,
    ];

    // Check explicit negation ("utan snö")
    let excludedHit = false;
    for (const ex of allExcluded) {
      if (matchQueryFormsAgainstWords(ex, allAssetWords) >= 0.75) {
        excludedHit = true;
        break;
      }
    }

    let hits = 0;
    let matchedPrimaryCount = 0;
    const reasonSet = new Set<string>();

    // Exact quoted OCR / title phrase match
    const haystackLower = `${asset.title} ${asset.analysis?.primarySubject || ''} ${ocrCombined}`.toLowerCase();
    for (const phrase of parsed.exactPhrases) {
      if (haystackLower.includes(phrase)) {
        hits += 6.5;
        reasonSet.add(`Exakt fras: "${phrase}"`);
      }
    }

    const ocrMultiplier = ocrFocused ? 4.4 : 3.5;

    for (const token of primaryTokens) {
      const ocrScore = matchQueryFormsAgainstWords(token, ocrWords) * ocrMultiplier;
      const titleScore = matchQueryFormsAgainstWords(token, titleWords) * 2.9;
      const subjectScore = matchQueryFormsAgainstWords(token, subjectWords) * 2.9;
      const tagScore = matchQueryFormsAgainstWords(token, tagWords) * 2.4;
      const objScore = matchQueryFormsAgainstWords(token, objectWords) * 2.3;
      const bodyScore = matchQueryFormsAgainstWords(token, bodyWords) * 1.2;

      const tokenBest = Math.max(ocrScore, titleScore, subjectScore, tagScore, objScore, bodyScore);
      if (tokenBest > 0) {
        matchedPrimaryCount++;
        hits += ocrScore + titleScore + subjectScore + tagScore + objScore + bodyScore;
        if (ocrScore >= 2.0) reasonSet.add('OCR-text');
        else if (subjectScore >= 2.0 || titleScore >= 2.0) reasonSet.add('Huvudmotiv');
        else if (objScore >= 1.6) reasonSet.add('Objekt');
        else if (tagScore >= 1.6) reasonSet.add('Tagg');
      }
    }

    for (const syn of expandedTokens) {
      const synOcr = matchQueryFormsAgainstWords(syn, ocrWords) * 1.6;
      const synTitle = matchQueryFormsAgainstWords(syn, titleWords) * 1.4;
      const synSubject = matchQueryFormsAgainstWords(syn, subjectWords) * 1.4;
      const synObj = matchQueryFormsAgainstWords(syn, objectWords) * 1.25;
      const synTag = matchQueryFormsAgainstWords(syn, tagWords) * 1.15;
      const synBody = matchQueryFormsAgainstWords(syn, bodyWords) * 0.7;

      const bestSyn = Math.max(synOcr, synTitle, synSubject, synObj, synTag, synBody);
      if (bestSyn > 0) {
        hits += (synOcr + synTitle + synSubject + synObj + synTag + synBody) * 0.55;
        reasonSet.add(`AI-synonym: ${syn}`);
      }
    }

    // Targeted color & media-type boost
    for (const col of targetColors) {
      if (matchQueryFormsAgainstWords(col, colorWords) >= 0.75) {
        hits += 2.1;
        reasonSet.add(`Färg: ${col}`);
      }
    }
    for (const mt of targetMedia) {
      if (assetMediaType === mt || assetMediaType.includes(mt)) {
        hits += 2.4;
        reasonSet.add(`Typ: ${mt}`);
      }
    }

    if (hits > 0 || excludedHit) {
      const denom = Math.max(1, primaryTokens.length);
      const coverageRatio = Math.min(1, matchedPrimaryCount / denom);
      const rawScore = excludedHit ? 0 : hits * (0.58 + 0.42 * coverageRatio);
      rawEntries.push({
        id: asset.localIdentifier,
        rawScore,
        reasons: Array.from(reasonSet).slice(0, 3),
        excludedHit,
      });
    }
  }

  const maxScore = Math.max(...rawEntries.map((m) => m.rawScore), 0);
  const result: Record<string, LexicalScoreDetail> = {};
  for (const item of rawEntries) {
    result[item.id] = {
      score: maxScore > 0 && item.rawScore > 0 ? Number((item.rawScore / maxScore).toFixed(4)) : 0,
      reasons: item.reasons,
      excludedHit: item.excludedHit,
    };
  }
  return result;
}

// Word-boundary aware lexical scoring (simulates SQLite FTS5 BM25 normalized score)
export function computeLexicalScores(
  query: string,
  assets: IndexedAsset[],
  intentHints?: SearchIntentHints
): Record<string, number> {
  const details = computeLexicalDetails(query, assets, intentHints);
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

    const s = Math.max(0, dotProduct(q, c.vector));
    const l = lexical[c.id] ?? detail?.score ?? 0;

    // Allow lexical hits with decent semantic support, or strong pure semantic matches
    if (s < options.minSemantic && l < 0.42) continue;

    const corroborationBonus = s >= 0.48 && l >= 0.5 ? 0.05 : 0;
    const combinedScore = Math.min(
      1,
      options.semanticWeight * s + (1 - options.semanticWeight) * l + corroborationBonus
    );

    const reasons = [...(detail?.reasons || [])];
    if (s >= 0.6 && !reasons.some((r) => r.startsWith('Semantisk'))) {
      reasons.push('Hög visuell likhet');
    }

    const confidenceLabel: ConfidenceLabel =
      combinedScore >= 0.78 || (l >= 0.85 && s >= 0.5)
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

