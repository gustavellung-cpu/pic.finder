import test from 'node:test';
import assert from 'node:assert/strict';
import {
  stripDataUrlPrefix,
  validateAnalyzeInput,
  validateEmbedInput,
  l2Normalize,
  blendNormalizedVectors,
  cosineSimilarity,
  computeSimilarityMatrix,
  rankServerCandidates,
  classifyOpenAIError,
  withExponentialBackoff,
  MemoryCache,
  buildAnalyzeCacheKey,
  buildEmbedCacheKey,
  buildSemanticSearchCacheKey,
  buildSmartAlbumsCacheKey,
  normalizeConversationHistory,
} from './apiCore';

test('stripDataUrlPrefix extracts mime type and base64 payload', () => {
  const res = stripDataUrlPrefix('data:image/png;base64, iVBORw0KGgoAAAANSUhEUg== ');
  assert.equal(res.detectedMimeType, 'image/png');
  assert.equal(res.base64, 'iVBORw0KGgoAAAANSUhEUg==');
});

test('validateAnalyzeInput rejects empty payload and accepts valid options', () => {
  const invalid = validateAnalyzeInput({});
  assert.equal(invalid.valid, false);

  const valid = validateAnalyzeInput({
    imageBase64: 'data:image/webp;base64,QUJDREVGR0hJSktMTU5PUA==',
    detailLevel: 'deep',
    language: 'en',
    includeAesthetics: true,
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.detailLevel, 'deep');
  assert.equal(valid.language, 'en');
  assert.equal(valid.includeAesthetics, true);
  assert.equal(valid.mimeType, 'image/webp');
});

test('validateEmbedInput validates text arrays up to 100 items, 3072 dimensions, and multimodal image input', () => {
  assert.equal(validateEmbedInput({ texts: [] }).valid, false);

  const valid = validateEmbedInput({
    texts: ['  Hund på stranden  ', 'Kvitto från café'],
    taskType: 'SEMANTIC_SIMILARITY',
    outputDimensionality: 3072,
    includeSimilarityMatrix: true,
  });
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.texts, ['Hund på stranden', 'Kvitto från café']);
  assert.equal(valid.taskType, 'SEMANTIC_SIMILARITY');
  assert.equal(valid.outputDimensionality, 3072);
  assert.equal(valid.includeSimilarityMatrix, true);

  const largeBatch = Array.from({ length: 100 }, (_, i) => `Foto ${i}`);
  assert.equal(validateEmbedInput({ texts: largeBatch }).valid, true);
  const tooLarge = Array.from({ length: 101 }, (_, i) => `Foto ${i}`);
  assert.equal(validateEmbedInput({ texts: tooLarge }).valid, false);
});

test('l2Normalize and computeSimilarityMatrix produce accurate cosine matrix', () => {
  const n = l2Normalize([3, 4]);
  assert.ok(Math.abs(n[0] - 0.6) < 1e-6);
  assert.ok(Math.abs(n[1] - 0.8) < 1e-6);

  const matrix = computeSimilarityMatrix([
    [1, 0, 0],
    [0, 1, 0],
    [1, 1, 0],
  ]);
  assert.equal(matrix[0][0], 1);
  assert.equal(matrix[1][1], 1);
  assert.equal(matrix[0][1], 0);
  assert.ok(Math.abs(matrix[0][2] - 0.7071) < 1e-4);
  assert.equal(cosineSimilarity([], [1, 2]), 0);
});

test('rankServerCandidates combines semantic similarity and expanded lexical terms', () => {
  const ranked = rankServerCandidates(
    'hund',
    ['golden retriever', 'strand'],
    [1, 0, 0],
    [
      {
        id: 'dog',
        title: 'Hund på stranden',
        searchDocument: 'Golden retriever vid havet',
        tags: ['hund', 'strand'],
        vector: [0.95, 0.1, 0],
      },
      {
        id: 'car',
        title: 'Röd sportbil',
        searchDocument: 'Bil på gatan',
        tags: ['bil'],
        vector: [0, 1, 0],
      },
    ],
    5
  );

  assert.equal(ranked.length, 1);
  assert.equal(ranked[0].id, 'dog');
  assert.ok(ranked[0].score > 0.8);
  assert.ok(ranked[0].matchedTerms.includes('hund'));
});

test('rankServerCandidates avoids short-word substring false positives like bil matching bild', () => {
  const ranked = rankServerCandidates(
    'bil',
    [],
    null,
    [
      {
        id: 'unrelated',
        title: 'Kattbild',
        searchDocument: 'Närbild och bildbeskrivning av en katt',
        tags: ['katt', 'bild'],
      },
      {
        id: 'car',
        title: 'Svart bil på väg',
        searchDocument: 'En svart bil som kör på en asfaltväg',
        tags: ['bil', 'porsche'],
      },
    ],
    5
  );

  assert.equal(ranked.length, 1);
  assert.equal(ranked[0].id, 'car');
  assert.deepEqual(ranked[0].matchedTerms, ['bil']);
});

test('classifyOpenAIError maps API errors and sanitizes nested 503 messages', () => {
  assert.equal(classifyOpenAIError({ message: 'API_KEY_INVALID' }).status, 400);
  assert.equal(classifyOpenAIError({ message: 'RESOURCE_EXHAUSTED 429' }).retryable, true);
  assert.equal(classifyOpenAIError({ status: 403, message: 'PERMISSION_DENIED' }).status, 403);

  const busy = classifyOpenAIError({
    message: '{"error":{"message":"{\\"error\\":{\\"code\\":503,\\"message\\":\\"high demand\\"}}"}}',
  });
  assert.equal(busy.status, 503);
  assert.equal(busy.retryable, true);
  assert.equal(busy.message.includes('{'), false);
});

test('withExponentialBackoff retries transient failures and resolves', async () => {
  let calls = 0;
  const result = await withExponentialBackoff(async () => {
    calls++;
    if (calls < 2) {
      throw { status: 503, message: 'UNAVAILABLE' };
    }
    return 'ok';
  }, 2, 10);

  assert.equal(result, 'ok');
  assert.equal(calls, 2);
});

test('MemoryCache enforces LRU capacity and tracks hits/misses accurately', () => {
  const cache = new MemoryCache<string>(2, 60_000);
  cache.set('k1', 'v1');
  cache.set('k2', 'v2');
  assert.equal(cache.get('k1'), 'v1');
  cache.set('k3', 'v3');
  assert.equal(cache.get('k2'), undefined);
  assert.equal(cache.get('k1'), 'v1');
  assert.equal(cache.get('k3'), 'v3');
  assert.equal(cache.hits, 3);
  assert.equal(cache.misses, 1);
});

test('buildAnalyzeCacheKey, buildEmbedCacheKey and buildSmartAlbumsCacheKey differentiate inputs', () => {
  const a1 = buildAnalyzeCacheKey({ base64: 'AAA', detailLevel: 'fast', language: 'sv', includeAesthetics: false });
  const a2 = buildAnalyzeCacheKey({ base64: 'AAA', detailLevel: 'deep', language: 'sv', includeAesthetics: false });
  assert.notEqual(a1, a2);

  const e1 = buildEmbedCacheKey({
    texts: ['hund'],
    taskType: 'RETRIEVAL_QUERY',
    outputDimensionality: 768,
    combineMultimodal: false,
  });
  const e2 = buildEmbedCacheKey({
    texts: ['katt'],
    taskType: 'RETRIEVAL_QUERY',
    outputDimensionality: 768,
    combineMultimodal: false,
  });
  assert.notEqual(e1, e2);

  assert.notEqual(buildSmartAlbumsCacheKey('catalog-a'), buildSmartAlbumsCacheKey('catalog-b'));
  assert.notEqual(
    buildSemanticSearchCacheKey({ query: 'hund', expandQuery: true, outputDimensionality: 768 }),
    buildSemanticSearchCacheKey({ query: 'katt', expandQuery: true, outputDimensionality: 768 })
  );
});

test('blendNormalizedVectors and rankServerCandidates excludedTerms work accurately', () => {
  const blended = blendNormalizedVectors([1, 0], [0, 1], 0.72);
  assert.ok(blended[0] > blended[1]);

  const ranked = rankServerCandidates(
    'hund',
    ['valp'],
    [1, 0],
    [
      { id: 'd1', title: 'Hund i skogen', searchDocument: 'Golden retriever i skog', vector: [0.95, 0.1] },
      { id: 'd2', title: 'Hund i snö', searchDocument: 'Golden retriever i djup snö', vector: [0.95, 0.1] },
    ],
    5,
    { excludedTerms: ['snö'] }
  );
  assert.equal(ranked.length, 1);
  assert.equal(ranked[0].id, 'd1');
});

test('normalizeConversationHistory filters invalid turns and bounds length', () => {
  const turns = normalizeConversationHistory(
    [
      { role: 'user', text: '  Hej  ' },
      { role: 'assistant', text: 'Hej! Vad vill du veta?' },
      { role: 'user', text: '' },
      null,
      { role: 'user', text: 'Vilka kvitton finns?' },
    ],
    2
  );
  assert.equal(turns.length, 2);
  assert.equal(turns[0].role, 'assistant');
  assert.equal(turns[1].text, 'Vilka kvitton finns?');
});

test('server search ignores filler and resists unrelated expansion and high cosine scores',()=>{
  const result=rankServerCandidates('hund med tulpan',['husdjur','skog'],[1,0],[
    {id:'a',title:'Hund med boll',vector:[1,0]},
    {id:'b',title:'En hund med en tulpan',vector:[0.6,0.8]},
    {id:'c',title:'Skog med sjö',vector:[1,0]}
  ]);
  assert.deepEqual(result.map(r=>r.id),['b']);
});
