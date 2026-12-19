import test from 'node:test';
import assert from 'node:assert/strict';
import {
  IndexedAsset,
  DEFAULT_PHOTO_LIBRARIES,
  blendVectors,
  buildSearchDocument,
  computeLexicalDetails,
  computeLexicalScores,
  extractWords,
  matchTokenAgainstWords,
  parseSearchQuery,
  rankSearchResults,
  normalizeVector,
  findSimilarAssets,
  computeLibraryInsights,
  filterAssetsByLibrary,
  computeLibraryBreakdown,
  rankByReferenceImageVector,
  findPotentialDuplicateClusters,
} from './picfinderEngine';

function createAsset(overrides: Partial<IndexedAsset>): IndexedAsset {
  return {
    localIdentifier: 'asset-1',
    imageUrl: 'https://example.com/a.jpg',
    title: 'Test',
    creationDate: '2026-07-14T12:00:00Z',
    modificationDate: '2026-07-14T12:00:00Z',
    status: 'indexed',
    ...overrides,
  };
}

test('extractWords splits Unicode Swedish words cleanly without punctuation noise', () => {
  assert.deepEqual(
    extractWords('Katt, gul-brun tulpan! 2026?'),
    ['katt', 'gul', 'brun', 'tulpan', '2026']
  );
});

test('matchTokenAgainstWords prevents short-word false positives while preserving Swedish compounds', () => {
  // Short 3-letter word "bil" must NOT match "bild" or "beskrivning"
  assert.equal(matchTokenAgainstWords('bil', ['bild', 'bildbeskrivning']), 0);
  assert.equal(matchTokenAgainstWords('bil', ['sportbil', 'bilar']), 0);
  assert.equal(matchTokenAgainstWords('bil', ['svart', 'bil', 'porsche']), 1.0);

  // Longer 4+ char word "strand" matches compound "sandstrand"
  assert.equal(matchTokenAgainstWords('strand', ['sandstrand']), 0.5);
  assert.equal(matchTokenAgainstWords('strand', ['strandpromenad']), 0.75);
});

test('computeLexicalScores does not falsely match unrelated photos on short words like "bil" or "mat"', () => {
  const assets: IndexedAsset[] = [
    createAsset({
      localIdentifier: 'cat-pic',
      title: 'Kattbild på soffan',
      descriptionText: 'En närbild av en randig katt',
      analysis: {
        suggestedTitle: 'Kattbild',
        primarySubject: 'Katt',
        description: 'En närbild av en katt i soffan, automatiskt formaterad.',
        mediaType: 'foto',
        objects: [{ name: 'katt', attributes: ['randig'] }],
        relations: [],
        scene: ['vardagsrum'],
        tags: ['katt', 'närbild'],
      },
    }),
    createAsset({
      localIdentifier: 'car-pic',
      title: 'Svart Porsche sportbil',
      descriptionText: 'En svart bil parkerad på en gata',
      analysis: {
        suggestedTitle: 'Svart sportbil',
        primarySubject: 'Porsche',
        description: 'En svart bil på en asfalterad gata',
        mediaType: 'foto',
        objects: [{ name: 'bil', attributes: ['svart'] }],
        relations: [],
        scene: ['gata'],
        tags: ['bil', 'porsche'],
      },
    }),
  ];

  const bilScores = computeLexicalScores('bil', assets);
  assert.equal(bilScores['cat-pic'], undefined);
  assert.equal(bilScores['car-pic'], 1);

  const matScores = computeLexicalScores('mat', assets);
  assert.equal(matScores['cat-pic'], undefined);
});

test('computeLexicalScores indexes dominantColors and season cleanly', () => {
  const assets: IndexedAsset[] = [
    createAsset({
      localIdentifier: 'summer-yellow',
      title: 'Solrosfält',
      creationDate: '2026-07-15T10:00:00Z',
      analysis: {
        description: 'Blommande fält',
        mediaType: 'foto',
        dominantColors: ['gul', 'grön'],
        objects: [],
        relations: [],
        scene: ['äng'],
        tags: ['blomma'],
      },
    }),
  ];

  assert.equal(computeLexicalScores('gul', assets)['summer-yellow'], 1);
  assert.equal(computeLexicalScores('sommar', assets)['summer-yellow'], 1);
});

test('buildSearchDocument includes suggestedTitle, primarySubject, counts, colors, and OCR', () => {
  const doc = buildSearchDocument(
    {
      suggestedTitle: 'Golden retriever med gul tulpan',
      primarySubject: 'Golden retriever',
      description: 'En golden retriever håller en gul tulpan i munnen.',
      mediaType: 'foto',
      objects: [{ name: 'tulpan', count: 2, attributes: ['gul'] }],
      dominantColors: ['gyllenbrun', 'gul', 'grå'],
      relations: ['hunden håller tulpanen'],
      scene: ['uteplats'],
      activities: ['posering'],
      visibleText: 'Kvitto 87 kr',
      tags: ['hund', 'tulpan'],
    },
    'EXTRA OCR',
    new Date('2026-07-14T12:00:00Z')
  );

  assert.match(doc, /Titel: Golden retriever med gul tulpan/);
  assert.match(doc, /Huvudmotiv: Golden retriever/);
  assert.match(doc, /2x gul tulpan/);
  assert.match(doc, /Färger: gyllenbrun, gul, grå/);
  assert.match(doc, /Text i bilden: Kvitto 87 kr/);
  assert.match(doc, /EXTRA OCR/);
});

test('rankSearchResults balances calibrated semantic similarity (0.42+) with lexical precision', () => {
  const qVec = normalizeVector([1, 0, 0]);
  const results = rankSearchResults(
    qVec,
    [
      { id: 'dog', vector: normalizeVector([0.55, 0.83, 0]) },
      { id: 'noise', vector: normalizeVector([0.2, 0.98, 0]) },
    ],
    { dog: 0.9 }
  );

  assert.equal(results.length, 1);
  assert.equal(results[0].id, 'dog');
  assert.ok(results[0].semantic > 0.5);
  assert.ok(results[0].score > 0.6);
});

test('findSimilarAssets ranks vectors + shared attributes accurately', () => {
  const assets: IndexedAsset[] = [
    createAsset({
      localIdentifier: 'target',
      albumCategory: 'Husdjur',
      embedding: normalizeVector([1, 0, 0]),
      analysis: {
        description: 'Hund',
        mediaType: 'foto',
        dominantColors: ['gul', 'beige'],
        objects: [{ name: 'hund' }],
        relations: [],
        scene: ['trädgård'],
        tags: ['hund', 'utomhus'],
      },
    }),
    createAsset({
      localIdentifier: 'close',
      albumCategory: 'Husdjur',
      embedding: normalizeVector([0.92, 0.39, 0]),
      analysis: {
        description: 'Katt',
        mediaType: 'foto',
        dominantColors: ['beige'],
        objects: [{ name: 'katt' }],
        relations: [],
        scene: ['trädgård'],
        tags: ['utomhus'],
      },
    }),
    createAsset({
      localIdentifier: 'far',
      albumCategory: 'Dokument',
      embedding: normalizeVector([0, 0, 1]),
      analysis: {
        description: 'Kod',
        mediaType: 'foto',
        dominantColors: ['svart'],
        objects: [{ name: 'laptop' }],
        relations: [],
        scene: ['kontor'],
        tags: ['kod'],
      },
    }),
  ];

  const similar = findSimilarAssets('target', assets, 2);
  assert.equal(similar.length, 1);
  assert.equal(similar[0].asset.localIdentifier, 'close');
  assert.ok(similar[0].similarity > 0.7);
});

test('computeLibraryInsights summarizes metrics, OCR coverage, and color distribution', () => {
  const insights = computeLibraryInsights([
    createAsset({
      localIdentifier: 'a1',
      status: 'indexed',
      albumCategory: 'Husdjur',
      ocrText: 'ABC',
      embedding: [1, 0],
      isFavorite: true,
      analysis: {
        description: 'x',
        mediaType: 'foto',
        dominantColors: ['svart', 'gul'],
        objects: [],
        relations: [],
        scene: [],
        tags: [],
        confidence: { overall: 0.9, ocrLegible: true },
      },
    }),
    createAsset({
      localIdentifier: 'a2',
      status: 'pending',
      albumCategory: 'Natur',
      isUserUpload: true,
      analysis: {
        description: 'y',
        mediaType: 'foto',
        dominantColors: ['svart'],
        objects: [],
        relations: [],
        scene: [],
        tags: [],
        confidence: { overall: 0.8, ocrLegible: false },
      },
    }),
  ]);

  assert.equal(insights.total, 2);
  assert.equal(insights.indexed, 1);
  assert.equal(insights.pending, 1);
  assert.equal(insights.withVectors, 1);
  assert.equal(insights.withOcr, 1);
  assert.equal(insights.favoriteCount, 1);
  assert.equal(insights.userUploadCount, 1);
  assert.equal(insights.avgConfidence, 0.85);
  assert.equal(insights.topColors[0].color, 'svart');
  assert.equal(insights.topColors[0].count, 2);
});

test('parseSearchQuery extracts quoted phrases, Swedish negations, colors, and media types', () => {
  const parsed = parseSearchQuery('gul blomma "ABC 123" utan snö kvitto');
  assert.deepEqual(parsed.exactPhrases, ['abc 123']);
  assert.deepEqual(parsed.excludedTerms, ['snö']);
  assert.ok(parsed.requiredColors.includes('gul'));
  assert.ok(parsed.requiredMediaTypes.includes('kvitto'));
  assert.equal(parsed.ocrFocused, true);
});

test('computeLexicalDetails supports Swedish plural forms while filtering excluded terms', () => {
  const assets: IndexedAsset[] = [
    createAsset({
      localIdentifier: 'car-clean',
      title: 'Svart bil på sommarväg',
      analysis: {
        suggestedTitle: 'Svart bil',
        primarySubject: 'Sportbil',
        description: 'En bil på torr väg',
        mediaType: 'foto',
        dominantColors: ['svart'],
        objects: [{ name: 'bil', attributes: ['svart'] }],
        relations: [],
        scene: ['väg'],
        tags: ['bil'],
      },
    }),
    createAsset({
      localIdentifier: 'car-snow',
      title: 'Bil i snö',
      analysis: {
        description: 'Bil parkerad i djup snö',
        mediaType: 'foto',
        objects: [{ name: 'bil' }, { name: 'snö' }],
        relations: [],
        scene: ['vinter'],
        tags: ['bil', 'snö'],
      },
    }),
  ];

  // Searching plural "bilar utan snö" matches car-clean and excludes car-snow
  const details = computeLexicalDetails('bilar utan snö', assets);
  assert.ok(details['car-clean'].score > 0);
  assert.equal(details['car-snow'].excludedHit, true);

  const ranked = rankSearchResults(
    normalizeVector([1, 0, 0]),
    [
      { id: 'car-clean', vector: normalizeVector([0.8, 0.6, 0]) },
      { id: 'car-snow', vector: normalizeVector([0.95, 0.31, 0]) },
    ],
    {},
    undefined,
    details
  );

  assert.equal(ranked.length, 1);
  assert.equal(ranked[0].id, 'car-clean');
  assert.ok((ranked[0].matchReasons || []).length > 0);
  assert.equal(ranked[0].confidenceLabel, 'Exakt träff');
});

test('blendVectors creates a unit-normalized hybrid query vector weighted toward primary', () => {
  const v = blendVectors([1, 0, 0], [0, 1, 0], 0.75);
  const mag = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  assert.ok(Math.abs(mag - 1) < 1e-6);
  assert.ok(v[0] > v[1]);
});

test('filterAssetsByLibrary and computeLibraryBreakdown partition multi-library collections cleanly', () => {
  const assets = [
    createAsset({ localIdentifier: 'a1', libraryId: 'default', status: 'indexed', ocrText: '123' }),
    createAsset({ localIdentifier: 'a2', libraryId: 'work-docs', status: 'indexed' }),
    createAsset({ localIdentifier: 'a3', status: 'pending' }),
  ];

  assert.equal(filterAssetsByLibrary(assets, 'all').length, 3);
  assert.equal(filterAssetsByLibrary(assets, 'default').length, 2);
  assert.equal(filterAssetsByLibrary(assets, 'work-docs').length, 1);

  const breakdown = computeLibraryBreakdown(assets, DEFAULT_PHOTO_LIBRARIES);
  assert.equal(breakdown[0].total, 2);
  assert.equal(breakdown[0].withOcr, 1);
  assert.equal(breakdown[1].total, 1);
});

test('rankByReferenceImageVector performs reverse visual search across library vectors', () => {
  const queryVec = normalizeVector([1, 0, 0]);
  const assets = [
    createAsset({ localIdentifier: 'self', embedding: normalizeVector([1, 0, 0]) }),
    createAsset({ localIdentifier: 'near', embedding: normalizeVector([0.9, 0.43, 0]) }),
    createAsset({ localIdentifier: 'diff', embedding: normalizeVector([0, 1, 0]) }),
  ];

  const hits = rankByReferenceImageVector(queryVec, assets, { excludeId: 'self' });
  assert.equal(hits.length, 1);
  assert.equal(hits[0].id, 'near');
  assert.equal(hits[0].confidenceLabel, 'Exakt träff');
});

test('findPotentialDuplicateClusters detects vector near-duplicates across arbitrary photos', () => {
  const assets = [
    createAsset({ localIdentifier: 'p1', embedding: normalizeVector([1, 0, 0]) }),
    createAsset({ localIdentifier: 'p2', embedding: normalizeVector([0.99, 0.14, 0]) }),
    createAsset({ localIdentifier: 'p3', embedding: normalizeVector([0, 1, 0]) }),
  ];

  const clusters = findPotentialDuplicateClusters(assets, 0.92);
  assert.equal(clusters.length, 1);
  assert.equal(clusters[0].assets.length, 2);
  assert.equal(clusters[0].source, 'vector');
});

test('computeLexicalScores supports Swedish month and year temporal queries', () => {
  const assets = [
    createAsset({
      localIdentifier: 'july-pic',
      title: 'Sommarbild',
      creationDate: '2026-07-14T12:00:00Z',
    }),
  ];

  assert.equal(computeLexicalScores('juli 2026', assets)['july-pic'], 1);
});

import {INITIAL_SAMPLE_PHOTOS} from '../data/samplePhotos';
const sampleAssets = INITIAL_SAMPLE_PHOTOS.map(a=>createAsset({...a,localIdentifier:a.id,creationDate:a.created}));
const find=(query:string,assets=sampleAssets)=>Object.keys(computeLexicalScores(query,assets));
const dogs=['asset-dog-tulip-001','asset-dog-tulip-dup'];

test('full Swedish subject and detail match, also with plurals and English aliases',()=>{
  for(const q of ['hund med tulpan','visa mina bilder på hundar med gula tulpaner',
      'hunden med en gul blomma i munnen','dog with yellow tulip','Buster juli 2026']){
    assert.deepEqual(find(q),dogs,q);
  }
  assert.deepEqual(find('med en på'),[]);
  assert.deepEqual(find('hund med katt'),[]);
  assert.deepEqual(find('hund utan tulpan'),[]);
  assert.deepEqual(find('svart bil'),['asset-black-porsche-008']);
  assert.deepEqual(find('katt med gröna ögon'),['asset-cat-bamboo-009']);
  assert.deepEqual(find('berg utan snö'),[]);
  assert.deepEqual(find('tulpan i augusti'),[]);
  assert.deepEqual(find('hund juli 2025'),[]);
});
test('a red tail light, a red wall and a yellow flower do not recolour the subject',()=>{
  assert.deepEqual(find('röd bil'),[]);
  assert.deepEqual(find('gul hund'),[]);
  const a=createAsset({title:'Bil framför röd vägg',analysis:{description:'Grå bil',mediaType:'foto',tags:[],
    objects:[{name:'bil',attributes:['grå']},{name:'vägg',attributes:['röd']}],relations:[],scene:[]}});
  assert.deepEqual(find('röda bilar',[a]),[]);
  assert.deepEqual(find('grå bil',[a]),['asset-1']);
});
test('quoted OCR needs consecutive whole words in one field, even with a close vector',()=>{
  const assets=[createAsset({localIdentifier:'x',ocrText:'ABC\n123'}),createAsset({localIdentifier:'y',ocrText:'ABC 1234'}),
    createAsset({localIdentifier:'z',title:'ABC',ocrText:'123'})];
  const q='”ABC 123”';
  assert.deepEqual(find(q,assets),['x']);
  assert.deepEqual(find('"CVC-911"'),['asset-black-porsche-008']);
  assert.deepEqual(find('"911 CVC"'),[]);
  const details=computeLexicalDetails(q,assets);
  assert.deepEqual(rankSearchResults([1,0],assets.map(a=>({id:a.localIdentifier,vector:[1,0]})),{},undefined,details).map(r=>r.id),['x']);
});
test('count is linked to the requested object, and an exclusion alone does not become a positive term',()=>{
  const assets=[1,2].map(n=>createAsset({localIdentifier:String(n),title:'Hund och boll',
    analysis:{description:'I parken',mediaType:'foto',tags:[],objects:[{name:'hund',count:n},{name:'boll',count:3-n}],relations:[],scene:[]}}));
  assert.deepEqual(find('två hundar',assets),['2']);
  assert.deepEqual(find('2 hundar',assets),['2']);
  assert.deepEqual(find('utan hund',assets),[]);
  assert.equal(find('utan hund').length,8);
});
test('hybrid search keeps all full matches ahead of incomplete candidates, without padding with filler',()=>{
  const assets=[...sampleAssets,createAsset({localIdentifier:'lone',title:'Hund vid havet'})];
  const details=computeLexicalDetails('hund med tulpan',assets,{expandedTerms:['katt','skog','blomma','med']});
  const candidates=assets.map(a=>({id:a.localIdentifier,vector:dogs.includes(a.localIdentifier)?[0.45,0.89]:[1,0]}));
  assert.deepEqual(rankSearchResults([1,0],candidates,{},undefined,details).map(r=>r.id).sort(),dogs);
  const related=computeLexicalDetails('vovve',assets,{expandedTerms:['hund']});
  assert.deepEqual(rankSearchResults([1,0],[{id:'lone',vector:[0.8,0.6]},{id:'asset-cat-bamboo-009',vector:[0.5,0.86]}],
      {},undefined,related).map(r=>r.id),['lone']);
});

test('relations preserve subject order and counts stay attached through a colour adjective',()=>{
  const assets=['hunden står bakom katten','katten står bakom hunden'].map((relation,i)=>
    createAsset({localIdentifier:String(i),title:'Hund och katt',analysis:{description:'Djur',mediaType:'foto',
      tags:[],objects:[{name:'hund',count:i+1,attributes:['svart']},{name:'katt',count:1}],relations:[relation],scene:[]}}));
  assert.deepEqual(find('hund bakom katt',assets),['0']);
  assert.deepEqual(find('katt bakom hund',assets),['1']);
  assert.deepEqual(find('två svarta hundar',assets),['1']);
  assert.deepEqual(find('hund utan hund',assets),[]);
});
