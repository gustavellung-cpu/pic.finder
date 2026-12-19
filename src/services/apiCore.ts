import {computeLexicalDetails,parseSearchQuery} from './picfinderEngine.ts';
import {createHash} from 'node:crypto';
export type DetailLevel = 'fast' | 'deep';
export type ApiLanguage = 'sv' | 'en';
export type EmbedTaskType =
  | 'RETRIEVAL_QUERY'
  | 'RETRIEVAL_DOCUMENT'
  | 'SEMANTIC_SIMILARITY'
  | 'CLASSIFICATION'
  | 'CLUSTERING';

export interface BatchAnalyzeItemInput {
  id: string;
  imageBase64: string;
  mimeType?: string;
}

export interface SearchCandidateDoc {
  id: string;
  title: string;
  searchDocument?: string;
  creationDate?: string;
  ocrText?: string;
  tags?: string[];
  vector?: number[];
}

export interface ApiErrorDetail {
  code: string;
  message: string;
  status: number;
  retryable: boolean;
}

export function stripDataUrlPrefix(input: string): { base64: string; detectedMimeType?: string } {
  const trimmed = (input || '').trim();
  const match = trimmed.match(/^data:([^;]+);base64,(.+)$/s);
  if (match) {
    return {
      detectedMimeType: match[1],
      base64: match[2].replace(/\s+/g, ''),
    };
  }
  return {
    base64: trimmed.replace(/\s+/g, ''),
  };
}

export function validateAnalyzeInput(body: unknown): {
  valid: boolean;
  error?: string;
  detailLevel: DetailLevel;
  language: ApiLanguage;
  includeAesthetics: boolean;
  cleanBase64: string;
  mimeType: string;
} {
  const obj = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const rawImage = typeof obj.imageBase64 === 'string' ? obj.imageBase64 : '';
  const { base64, detectedMimeType } = stripDataUrlPrefix(rawImage);

  if (!base64 || base64.length < 8) {
    return {
      valid: false,
      error: 'imageBase64 saknas eller är ogiltig',
      detailLevel: 'fast',
      language: 'sv',
      includeAesthetics: false,
      cleanBase64: '',
      mimeType: 'image/jpeg',
    };
  }

  const detailLevel: DetailLevel = obj.detailLevel === 'deep' ? 'deep' : 'fast';
  const language: ApiLanguage = obj.language === 'en' ? 'en' : 'sv';
  const includeAesthetics = Boolean(obj.includeAesthetics);
  const mimeType =
    (typeof obj.mimeType === 'string' && obj.mimeType.trim()) ||
    detectedMimeType ||
    'image/jpeg';

  return {
    valid: true,
    detailLevel,
    language,
    includeAesthetics,
    cleanBase64: base64,
    mimeType,
  };
}

export function validateEmbedInput(body: unknown): {
  valid: boolean;
  error?: string;
  texts: string[];
  taskType: EmbedTaskType;
  outputDimensionality: 768 | 1536 | 3072;
  includeSimilarityMatrix: boolean;
  imageBase64?: string;
  imageMimeType?: string;
} {
  const obj = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const rawTexts = Array.isArray(obj.texts)
    ? obj.texts.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).map((t) => t.trim())
    : [];

  const rawImage = typeof obj.imageBase64 === 'string' && obj.imageBase64.trim() ? obj.imageBase64 : undefined;
  let cleanImg: string | undefined;
  let imgMime: string | undefined;
  if (rawImage) {
    const parsed = stripDataUrlPrefix(rawImage);
    if (parsed.base64.length >= 8) {
      cleanImg = parsed.base64;
      imgMime =
        (typeof obj.imageMimeType === 'string' && obj.imageMimeType.trim()) ||
        parsed.detectedMimeType ||
        'image/jpeg';
    }
  }

  if (rawTexts.length === 0 && !cleanImg) {
    return {
      valid: false,
      error: 'texts måste innehålla minst en textsträng eller en imageBase64',
      texts: [],
      taskType: 'RETRIEVAL_DOCUMENT',
      outputDimensionality: 768,
      includeSimilarityMatrix: false,
    };
  }

  if (rawTexts.length > 100) {
    return {
      valid: false,
      error: 'Max 100 texter per batch-anrop stöds',
      texts: [],
      taskType: 'RETRIEVAL_DOCUMENT',
      outputDimensionality: 768,
      includeSimilarityMatrix: false,
    };
  }

  const allowedTasks: EmbedTaskType[] = [
    'RETRIEVAL_QUERY',
    'RETRIEVAL_DOCUMENT',
    'SEMANTIC_SIMILARITY',
    'CLASSIFICATION',
    'CLUSTERING',
  ];
  const taskType: EmbedTaskType = allowedTasks.includes(obj.taskType as EmbedTaskType)
    ? (obj.taskType as EmbedTaskType)
    : 'RETRIEVAL_DOCUMENT';

  const dim = Number(obj.outputDimensionality);
  const outputDimensionality: 768 | 1536 | 3072 =
    dim === 1536 ? 1536 : dim === 3072 ? 3072 : 768;

  return {
    valid: true,
    texts: rawTexts,
    taskType,
    outputDimensionality,
    includeSimilarityMatrix: Boolean(obj.includeSimilarityMatrix),
    imageBase64: cleanImg,
    imageMimeType: imgMime,
  };
}

export function l2Normalize(vec: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    sumSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(sumSq);
  if (norm <= 0) return vec.slice();
  return vec.map((v) => v / norm);
}

export function blendNormalizedVectors(primary: number[], secondary: number[], primaryWeight = 0.72): number[] {
  if (!secondary || secondary.length !== primary.length) {
    return l2Normalize(primary);
  }
  const a = l2Normalize(primary);
  const b = l2Normalize(secondary);
  const wA = Math.min(1, Math.max(0, primaryWeight));
  const wB = 1 - wA;
  return l2Normalize(a.map((v, i) => v * wA + b[i] * wB));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom <= 0) return 0;
  return dot / denom;
}

export function computeSimilarityMatrix(vectors: number[][]): number[][] {
  return vectors.map((va, i) =>
    vectors.map((vb, j) => {
      if (i === j) return 1;
      return Number(cosineSimilarity(va, vb).toFixed(4));
    })
  );
}

function extractWordsSafe(text: string): string[] {
  return (text || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
}

function matchWordToken(token: string, words: string[]): number {
  let best = 0;
  for (const w of words) {
    if (w === token) return 1.0;
    if (token.length >= 4 && w.startsWith(token)) best = Math.max(best, 0.75);
    else if (token.length >= 4 && w.includes(token)) best = Math.max(best, 0.5);
  }
  return best;
}

export function scoreLexicalMatch(
  queryTokens: string[],
  doc: SearchCandidateDoc,
  ocrFocused = false
): number {
  if (queryTokens.length === 0) return 0;
  const titleWords = extractWordsSafe(doc.title || '');
  const bodyWords = extractWordsSafe(doc.searchDocument || '');
  const ocrWords = extractWordsSafe(doc.ocrText || '');
  const tagWords = extractWordsSafe((doc.tags || []).join(' '));

  const ocrWeight = ocrFocused ? 4.2 : 3.2;
  let hits = 0;
  for (const token of queryTokens) {
    hits += matchWordToken(token, titleWords) * 2.8;
    hits += matchWordToken(token, ocrWords) * ocrWeight;
    hits += matchWordToken(token, tagWords) * 2.4;
    hits += matchWordToken(token, bodyWords) * 1.1;
  }
  return hits;
}

export function tokenizeQuery(query: string): string[] {
  return extractWordsSafe(query).filter((w) => w.length > 1);
}

export interface ServerRankingHints {
  excludedTerms?: string[];
  requiredColors?: string[];
  requiredMediaTypes?: string[];
  ocrFocused?: boolean;
}

export function rankServerCandidates(
  query: string,
  expandedTerms: string[],
  queryVector: number[] | null,
  candidates: SearchCandidateDoc[],
  topK = 25,
  hints?: ServerRankingHints
): Array<{
  id: string;
  title: string;
  score: number;
  semanticScore: number;
  lexicalScore: number;
  matchedTerms: string[];
}> {
  const primaryTokens = tokenizeQuery(parseSearchQuery(query).positiveQuery);
  const allTokens = Array.from(new Set([...primaryTokens, ...expandedTerms.flatMap(tokenizeQuery)]));
  const evidence=computeLexicalDetails(query, candidates.map(c=>({
    localIdentifier:c.id, title:c.title, imageUrl:'', status:'indexed',
    creationDate:c.creationDate || '', modificationDate:'', ocrText:c.ocrText,
    descriptionText:c.searchDocument, albumCategory:(c.tags || []).join(' ')
  })),{...hints,expandedTerms});
  const normQuery = queryVector && queryVector.length > 0 ? l2Normalize(queryVector) : null;

  const ranked = candidates
    .map(c => {
      const candidateWords = extractWordsSafe(
        `${c.title} ${c.searchDocument || ''} ${c.ocrText || ''} ${(c.tags || []).join(' ')}`
      );
      const match=evidence[c.id];
      if(!match || match.excludedHit)return null;
      const lexNorm=match.score;
      let semScore = 0;
      if (normQuery && c.vector && c.vector.length === normQuery.length) {
        semScore = Math.max(0, cosineSimilarity(normQuery, c.vector));
      }

      if(!Number.isFinite(semScore) || (!lexNorm && semScore<(match.semanticFloor || 0.68)))return null;
      let boost = 0;
      for (const col of hints?.requiredColors || []) {
        if (matchWordToken(col.toLowerCase(), candidateWords) >= 0.75) boost += 0.06;
      }
      for (const mt of hints?.requiredMediaTypes || []) {
        if (matchWordToken(mt.toLowerCase(), candidateWords) >= 0.75) boost += 0.08;
      }

      const combined = Math.min(
        1,
        (normQuery && c.vector && c.vector.length === normQuery.length
          ? 0.66 * semScore + 0.34 * lexNorm
          : lexNorm) + boost
      );

      const matchedTerms = allTokens.filter((t) => matchWordToken(t, candidateWords) > 0);

      return {
        id: c.id,
        title: c.title,
        score: Number(combined.toFixed(4)),
        semanticScore: Number(semScore.toFixed(4)),
        lexicalScore: Number(lexNorm.toFixed(4)),
        matchedTerms,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  return ranked
    .filter((r) => r.score > 0.12)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

function unwrapNestedErrorMessage(raw: string): string {
  let current = (raw || '').trim();
  for (let depth = 0; depth < 3; depth++) {
    if (!current.startsWith('{')) break;
    try {
      const parsed = JSON.parse(current);
      const next =
        (typeof parsed?.error?.message === 'string' && parsed.error.message) ||
        (typeof parsed?.message === 'string' && parsed.message) ||
        '';
      if (!next || next === current) break;
      current = next.trim();
    } catch {
      break;
    }
  }
  return current.replace(/\s+/g, ' ').trim();
}

export function classifyOpenAIError(err: unknown): ApiErrorDetail {
  const anyErr = err as { status?: number; code?: string | number; message?: string } | undefined;
  const rawMsg = anyErr?.message || String(err || 'Okänt API-fel');
  const msg = unwrapNestedErrorMessage(rawMsg);
  const statusNum = typeof anyErr?.status === 'number' ? anyErr.status : 0;

  if (/API_KEY_INVALID|API key not valid|401/i.test(rawMsg) || statusNum === 401) {
    return {
      code: 'API_KEY_INVALID',
      message: 'Ogiltig OpenAI API-nyckel. Kontrollera OPENAI_API_KEY i Settings > Secrets.',
      status: 400,
      retryable: false,
    };
  }
  if (/PERMISSION_DENIED|403/i.test(rawMsg) || statusNum === 403) {
    return {
      code: 'PERMISSION_DENIED',
      message: 'Åtkomst nekad av OpenAI API. Kontrollera API-nyckelns behörigheter i Settings > Secrets.',
      status: 403,
      retryable: false,
    };
  }
  if (statusNum === 429 && anyErr?.code === 'insufficient_quota') {
    return {code:'OPENAI_QUOTA',status:429,retryable:false,
      message:'OpenAI-projektets kvot är slut. Kontrollera saldo och användningsgräns.'};
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(rawMsg) || statusNum === 429) {
    return {
      code: 'RESOURCE_EXHAUSTED',
      message: 'Kvotgränsen för OpenAI API nåddes (429). Försök igen om en stund.',
      status: 429,
      retryable: true,
    };
  }
  if (/NOT_FOUND|404/i.test(rawMsg) || statusNum === 404) {
    return {
      code: 'MODEL_NOT_FOUND',
      message: `Begärd modell hittades inte: ${msg}`,
      status: 404,
      retryable: false,
    };
  }
  if (statusNum >= 500 || /UNAVAILABLE|503|500|ETIMEDOUT|ECONNRESET|high demand/i.test(rawMsg)) {
    return {
      code: 'UPSTREAM_UNAVAILABLE',
      message: 'OpenAI AI har tillfällig hög belastning just nu. Försök igen om några sekunder.',
      status: 503,
      retryable: true,
    };
  }
  return {
    code: 'OPENAI_ERROR',
    message: msg,
    status: statusNum >= 400 ? statusNum : 500,
    retryable: false,
  };
}

export async function withExponentialBackoff<T>(
  fn: () => Promise<T>,
  maxRetries = 2,
  baseDelayMs = 300
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const detail = classifyOpenAIError(err);
      if (!detail.retryable || attempt === maxRetries) {
        throw err;
      }
      const isTransientBusy = detail.status === 429 || detail.status === 502 || detail.status === 503;
      const effectiveBase =
        isTransientBusy && baseDelayMs >= 100 ? Math.max(baseDelayMs, 1200) : baseDelayMs;
      const jitter = baseDelayMs >= 100 ? Math.floor(Math.random() * 180) : 0;
      const waitMs = effectiveBase * Math.pow(2, attempt) + jitter;
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
  throw lastError;
}

export function fastStableHash(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

export function buildAnalyzeCacheKey(params: {
  base64: string;
  detailLevel: DetailLevel;
  language: ApiLanguage;
  includeAesthetics: boolean;
}): string {
  const imgHash = fastStableHash(params.base64);
  return `analyze:${params.detailLevel}:${params.language}:${params.includeAesthetics ? '1' : '0'}:${imgHash}`;
}

export function buildEmbedCacheKey(params: {
  texts: string[];
  taskType: EmbedTaskType;
  outputDimensionality: 768 | 1536 | 3072;
  combineMultimodal: boolean;
  imageBase64?: string;
}): string {
  const payload = `${params.taskType}|${params.outputDimensionality}|${params.combineMultimodal ? '1' : '0'}|${params.texts.join('\u0001')}|${params.imageBase64 ? fastStableHash(params.imageBase64) : ''}`;
  return `embed:${fastStableHash(payload)}`;
}

export function buildSmartAlbumsCacheKey(catalogText: string): string {
  return `smartalbums:${fastStableHash(catalogText)}`;
}

export function buildSemanticSearchCacheKey(params: {
  query: string;
  expandQuery: boolean;
  outputDimensionality: number;
}): string {
  return `sem:${params.expandQuery ? '1' : '0'}:${params.outputDimensionality}:${fastStableHash(params.query.trim().toLowerCase())}`;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class MemoryCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly maxEntries: number;
  private readonly ttlMs: number;
  public hits = 0;
  public misses = 0;

  constructor(maxEntries = 128, ttlMs = 30 * 60 * 1000) {
    this.maxEntries = Math.max(1, maxEntries);
    this.ttlMs = Math.max(1000, ttlMs);
  }

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses++;
      return undefined;
    }
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      this.misses++;
      return undefined;
    }
    // Refresh LRU order
    this.store.delete(key);
    this.store.set(key, entry);
    this.hits++;
    return entry.value;
  }

  set(key: string, value: T): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + this.ttlMs,
    });
  }

  get size(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
    this.hits = 0;
    this.misses = 0;
  }
}

export interface ConversationTurn {
  role: 'user' | 'assistant';
  text: string;
}

/**
 * Sanitizes and bounds multi-turn chat history for RAG /v1/ask-library requests.
 */
export function normalizeConversationHistory(
  rawHistory: unknown,
  maxTurns = 8
): ConversationTurn[] {
  if (!Array.isArray(rawHistory)) return [];
  const clean: ConversationTurn[] = [];
  for (const item of rawHistory) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const role = obj.role === 'assistant' ? 'assistant' : obj.role === 'user' ? 'user' : null;
    const text = typeof obj.text === 'string' ? obj.text.trim() : '';
    if (!role || !text) continue;
    clean.push({ role, text: text.slice(0, 1200) });
  }
  return clean.slice(-Math.max(1, maxTurns));
}
